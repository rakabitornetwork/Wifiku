<?php

namespace App\Services\Billing;

use App\Enums\BillingMode;
use App\Enums\CustomerStatus;
use App\Enums\InvoiceItemType;
use App\Enums\InvoiceStatus;
use App\Models\Customer;
use App\Models\Invoice;
use App\Services\Settings\SettingService;
use App\Services\Whatsapp\CustomerNotifier;
use Carbon\CarbonImmutable;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;

/**
 * Membuat invoice siklus berjalan untuk pelanggan, termasuk prorata bulan pertama.
 *
 * Siklus tagihan dimulai pada billing_day dan berakhir sehari sebelum billing_day bulan berikutnya.
 * Invoice pertama dihitung prorata bila tanggal pasang jatuh setelah awal siklus.
 * Satu siklus hanya punya satu invoice (unik pada customer_id + period_end), jadi aman dijalankan berulang.
 */
class InvoiceGeneratorService
{
    private const MAX_NUMBER_ATTEMPTS = 5;

    public function __construct(
        private readonly ProrataCalculator $prorata,
        private readonly CustomerNotifier $notifier,
        private readonly SettingService $settings,
    ) {}

    /**
     * Siklus tagihan yang memuat $date untuk tanggal tagihan $billingDay (1–31).
     *
     * @return array{0: CarbonImmutable, 1: CarbonImmutable}
     */
    public function cycleContaining(int $billingDay, CarbonImmutable $date): array
    {
        return $this->prorata->cycleContaining($billingDay, $date);
    }

    /**
     * Bayar di akhir (bawaan): pelanggan memakai layanan dulu, invoice periode yang baru selesai terbit pada tanggal tagihan.
     * Bayar di muka: invoice periode yang baru dimulai terbit pada tanggal tagihan.
     */
    public function isPostpaid(?BillingMode $mode = null): bool
    {
        return ($mode ?? $this->globalMode()) === BillingMode::Postpaid;
    }

    /**
     * Mode dari pengaturan sistem, dipakai pelanggan yang tidak punya mode sendiri.
     */
    public function globalMode(): BillingMode
    {
        return $this->settings->get('billing', 'mode') === 'prepaid' ? BillingMode::Prepaid : BillingMode::Postpaid;
    }

    /**
     * Berapa hari sebelum tanggal tagihan invoice (bayar di akhir) diterbitkan; selalu 0 pada mode bayar di muka.
     */
    public function issueLeadDays(?BillingMode $mode = null): int
    {
        return $this->isPostpaid($mode) ? max(0, (int) $this->settings->get('billing', 'issue_days_before')) : 0;
    }

    /**
     * Siklus yang ditagih pada $today: siklus berjalan (bayar di muka) atau siklus yang berakhir tepat sebelum tanggal
     * tagihan terdekat (bayar di akhir). Dengan lead N hari, siklus itu sudah ditagih N hari sebelum tanggal tagihan.
     *
     * @return array{0: CarbonImmutable, 1: CarbonImmutable}
     */
    public function billableCycle(int $billingDay, CarbonImmutable $today, ?BillingMode $mode = null): array
    {
        $today = $today->startOfDay();

        if (! $this->isPostpaid($mode)) {
            return $this->cycleContaining($billingDay, $today);
        }

        [$start] = $this->cycleContaining($billingDay, $today->addDays($this->issueLeadDays($mode)));

        return $this->cycleContaining($billingDay, $start->subDay());
    }

    /**
     * Buat invoice siklus yang memuat $today; kembalikan invoice yang sudah ada bila siklus itu sudah ditagih.
     * Mengembalikan null bila pelanggan tidak perlu ditagih (nonaktif, belum terpasang, atau paketnya gratis/Rp 0).
     */
    public function generateFor(Customer $customer, CarbonImmutable $today): ?Invoice
    {
        $today = $today->startOfDay();

        if ($customer->trashed() || $customer->status === CustomerStatus::Inactive) {
            return null;
        }

        $installedAt = CarbonImmutable::parse($customer->installed_at)->startOfDay();

        [$cycleStart, $cycleEnd] = $this->billableCycle($customer->billing_day, $today, $customer->billing_mode);

        // Bayar di muka: belum terpasang hari ini. Bayar di akhir: layanan baru mulai setelah periode yang ditagih berakhir.
        if ($installedAt->greaterThan($this->isPostpaid($customer->billing_mode) ? $cycleEnd : $today)) {
            return null;
        }

        $customer->loadMissing('package');

        // Paket Rp 0 (akun internal: server, tunnel, self-service) tidak ditagih; tagihan Rp 0 tak bisa dibayar sehingga
        // pelanggannya akan tertunggak selamanya dan ikut diisolir.
        if ($customer->package->price <= 0) {
            return null;
        }

        if ($existing = $this->existingFor($customer, $cycleEnd)) {
            return $existing;
        }

        $serviceStart = $installedAt->max($cycleStart);
        $isProrated = $serviceStart->greaterThan($cycleStart);
        $price = $customer->package->price;

        $prorata = $isProrated ? $this->prorata->calculate($price, $serviceStart, $cycleStart, $cycleEnd) : null;
        $total = $prorata['amount'] ?? $price;

        $invoice = $this->createWithRetry(
            fn (): Invoice => $this->createInvoice($customer, $today, $serviceStart, $cycleEnd, $total, $prorata, $this->dueDateFor($customer, $today, $cycleEnd)),
            fn (): ?Invoice => $this->existingFor($customer, $cycleEnd),
        );

        if (! $invoice->wasRecentlyCreated) {
            return $invoice;
        }

        $this->notifier->invoiceIssued($invoice->setRelation('customer', $customer));

        return $invoice;
    }

    /**
     * @param  array{amount: int, days: int, period_days: int}|null  $prorata
     */
    private function createInvoice(Customer $customer, CarbonImmutable $today, CarbonImmutable $serviceStart, CarbonImmutable $cycleEnd, int $total, ?array $prorata, ?CarbonImmutable $dueDate = null): Invoice
    {
        $invoice = Invoice::create([
            'invoice_number' => $this->nextNumber($today),
            'customer_id' => $customer->id,
            'period_start' => $serviceStart,
            'period_end' => $cycleEnd,
            'issue_date' => $today,
            'due_date' => $dueDate ?? $today->addDays($customer->due_days),
            'is_prorated' => $prorata !== null,
            'prorata_days' => $prorata['days'] ?? null,
            'period_days' => $prorata['period_days'] ?? null,
            'subtotal' => $total,
            'discount' => 0,
            'tax' => 0,
            'total' => $total,
            'amount_paid' => 0,
            'status' => InvoiceStatus::Unpaid,
        ]);

        $period = $serviceStart->format('d/m/Y').' – '.$cycleEnd->format('d/m/Y');

        $invoice->items()->create([
            'type' => $prorata ? InvoiceItemType::Prorata : InvoiceItemType::Package,
            'description' => $prorata
                ? "{$customer->package->name} (prorata {$prorata['days']}/{$prorata['period_days']} hari, {$period})"
                : "{$customer->package->name} ({$period})",
            'quantity' => 1,
            'unit_price' => $total,
            'amount' => $total,
        ]);

        return $invoice;
    }

    /**
     * Jatuh tempo: bayar di akhir mengikuti tanggal tagihan (hari setelah periode berakhir), bukan tanggal terbit, supaya
     * invoice yang terbit lebih awal tetap jatuh tempo pada tanggal tagihan. Bayar di muka: tanggal terbit + due_days.
     */
    private function dueDateFor(Customer $customer, CarbonImmutable $today, CarbonImmutable $cycleEnd): ?CarbonImmutable
    {
        return $this->isPostpaid($customer->billing_mode) ? $today->max($cycleEnd->addDay())->addDays($customer->due_days) : null;
    }

    public function existingFor(Customer $customer, CarbonImmutable $cycleEnd): ?Invoice
    {
        return Invoice::withTrashed()->where('customer_id', $customer->id)->where('period_end', $cycleEnd)->first();
    }

    /**
     * Terbitkan invoice atas permintaan admin untuk periode dan jatuh tempo pilihan (boleh sudah lewat). Tidak mengirim
     * pesan apa pun; pemanggil memutuskan pesan tagihan atau isolir. Pemanggil memastikan periodenya belum ditagih.
     */
    public function issueManually(Customer $customer, CarbonImmutable $periodStart, CarbonImmutable $periodEnd, CarbonImmutable $dueDate, int $total, ?array $prorata = null): Invoice
    {
        $today = CarbonImmutable::today();

        return $this->createWithRetry(fn (): Invoice => $this->createInvoice($customer, $today, $periodStart->startOfDay(), $periodEnd->startOfDay(), $total, $prorata, $dueDate->startOfDay()));
    }

    /**
     * Usulan periode dan nominal untuk tagihan manual, dengan aturan yang sama dengan penerbit otomatis: periode mulai
     * tidak lebih awal dari Awal penagihan, dan nominalnya prorata bila layanan baru mulai di tengah siklus. Bila Awal
     * penagihan jatuh setelah siklus yang sedang ditagih, usulannya siklus yang memuat Awal penagihan itu.
     *
     * @return array{period_start: CarbonImmutable, period_end: CarbonImmutable, amount: int, monthly_price: int, prorata: array{amount: int, days: int, period_days: int}|null}
     */
    public function proposeManualPeriod(Customer $customer, CarbonImmutable $today): array
    {
        $customer->loadMissing('package');
        $installedAt = CarbonImmutable::parse($customer->installed_at)->startOfDay();
        [$cycleStart, $cycleEnd] = $this->billableCycle($customer->billing_day, $today, $customer->billing_mode);

        if ($installedAt->greaterThan($cycleEnd)) {
            [$cycleStart, $cycleEnd] = $this->cycleContaining($customer->billing_day, $installedAt);
        }

        $serviceStart = $installedAt->max($cycleStart);
        $price = (int) $customer->package->price;
        $prorata = $serviceStart->greaterThan($cycleStart) ? $this->prorata->calculate($price, $serviceStart, $cycleStart, $cycleEnd) : null;

        return [
            'period_start' => $serviceStart,
            'period_end' => $cycleEnd,
            'amount' => $prorata['amount'] ?? $price,
            'monthly_price' => $price,
            'prorata' => $prorata,
        ];
    }

    /**
     * Rincian prorata bila periode manual yang dipilih adalah bagian siklus (mulai setelah awal siklus) dan nominalnya sama
     * dengan hitungan prorata; selain itu null, dan invoice dicatat sebagai tagihan biasa dengan nominal pilihan admin.
     *
     * @return array{amount: int, days: int, period_days: int}|null
     */
    public function prorataMatching(Customer $customer, CarbonImmutable $periodStart, CarbonImmutable $periodEnd, int $total): ?array
    {
        $customer->loadMissing('package');
        [$cycleStart, $cycleEnd] = $this->cycleContaining($customer->billing_day, $periodEnd);

        if (! $periodEnd->startOfDay()->equalTo($cycleEnd) || ! $periodStart->startOfDay()->greaterThan($cycleStart)) {
            return null;
        }

        $prorata = $this->prorata->calculate((int) $customer->package->price, $periodStart, $cycleStart, $cycleEnd);

        return $prorata['amount'] === $total ? $prorata : null;
    }

    /**
     * Jalankan $create dalam transaksi dan ulangi bila bentrok indeks unik (nomor invoice dipakai proses lain, atau
     * periode yang sama sudah ditagih). Pada bentrok, $existing dipanggil lebih dulu: bila mengembalikan invoice, invoice
     * itu yang dipakai. Pemanggil membedakan invoice baru dari yang sudah ada lewat `wasRecentlyCreated`.
     *
     * @param  callable(): Invoice  $create
     * @param  (callable(): ?Invoice)|null  $existing
     */
    public function createWithRetry(callable $create, ?callable $existing = null): Invoice
    {
        for ($attempt = 1; ; $attempt++) {
            try {
                return DB::transaction($create);
            } catch (UniqueConstraintViolationException $exception) {
                if ($existing !== null && ($found = $existing()) !== null) {
                    return $found;
                }

                if ($attempt >= self::MAX_NUMBER_ATTEMPTS) {
                    throw $exception;
                }
            }
        }
    }

    /**
     * Invoice satu baris tanpa prorata, diskon, atau pajak untuk tagihan di luar siklus pelanggan (VPN Tunnel, biaya akses mitra).
     *
     * @param  array<string, int>  $owner  kolom pemilik invoice, mis. `['vpn_account_id' => 1]`
     */
    public function createFlatInvoice(array $owner, CarbonImmutable $today, CarbonImmutable $periodStart, CarbonImmutable $periodEnd, CarbonImmutable $dueDate, int $total, InvoiceItemType $itemType, string $description): Invoice
    {
        $invoice = Invoice::create([
            ...$owner,
            'invoice_number' => $this->nextNumber($today),
            'period_start' => $periodStart,
            'period_end' => $periodEnd,
            'issue_date' => $today,
            'due_date' => $dueDate,
            'is_prorated' => false,
            'subtotal' => $total,
            'discount' => 0,
            'tax' => 0,
            'total' => $total,
            'amount_paid' => 0,
            'status' => InvoiceStatus::Unpaid,
        ]);

        $invoice->items()->create([
            'type' => $itemType,
            'description' => $description,
            'quantity' => 1,
            'unit_price' => $total,
            'amount' => $total,
        ]);

        return $invoice;
    }

    /**
     * Nomor invoice berikutnya bulan ini (dipakai juga oleh tagihan VPN).
     */
    public function nextNumber(CarbonImmutable $today): string
    {
        $prefix = 'INV/'.$today->format('ym').'/';
        $last = Invoice::withTrashed()->where('invoice_number', 'like', $prefix.'%')->max('invoice_number');
        $sequence = $last === null ? 1 : (int) substr($last, -5) + 1;

        return $prefix.str_pad((string) $sequence, 5, '0', STR_PAD_LEFT);
    }
}
