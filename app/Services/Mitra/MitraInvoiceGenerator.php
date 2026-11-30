<?php

namespace App\Services\Mitra;

use App\Enums\InvoiceItemType;
use App\Enums\InvoiceStatus;
use App\Models\Invoice;
use App\Models\User;
use App\Services\Billing\InvoiceGeneratorService;
use App\Services\Settings\SettingService;
use App\Services\Whatsapp\CustomerNotifier;
use Carbon\CarbonImmutable;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Facades\DB;
use LogicException;

/**
 * Menerbitkan tagihan biaya akses bulanan Mitra Penagih menjelang masa aksesnya habis.
 *
 * Periode tagihan dimulai sehari setelah `mitra_access_until` (atau hari ini bila akses sudah habis)
 * dan berlangsung satu bulan. Selama sudah ada invoice yang periodenya melewati `mitra_access_until`,
 * mitra tidak ditagih lagi, jadi aman dijalankan berulang.
 */
class MitraInvoiceGenerator
{
    private const MAX_NUMBER_ATTEMPTS = 5;

    public function __construct(
        private readonly InvoiceGeneratorService $numbers,
        private readonly SettingService $settings,
        private readonly CustomerNotifier $notifier,
    ) {}

    /**
     * Apakah mitra ini perlu ditagih perpanjangan akses pada $today.
     * Mitra gratis (fee 0), nonaktif, bukan Mitra, atau yang belum pernah aktif (ditangani issueInitial) tidak ditagih.
     */
    public function isDue(User $mitra, CarbonImmutable $today): bool
    {
        if (! $this->isBillable($mitra) || $mitra->mitra_access_until === null) {
            return false;
        }

        $accessUntil = CarbonImmutable::parse($mitra->mitra_access_until)->startOfDay();
        $leadDays = (int) $this->settings->get('billing', 'mitra_invoice_days_before');

        if ($accessUntil->greaterThan($today->startOfDay()->addDays($leadDays))) {
            return false;
        }

        return ! $mitra->mitraInvoices()
            ->where('status', '!=', InvoiceStatus::Cancelled)
            ->where('period_end', '>', $accessUntil)
            ->exists();
    }

    /**
     * Terbitkan invoice perpanjangan akses bila mitra jatuh tempo ditagih; null bila belum perlu.
     */
    public function generateFor(User $mitra, CarbonImmutable $today): ?Invoice
    {
        $today = $today->startOfDay();

        if (! $this->isDue($mitra, $today)) {
            return null;
        }

        $accessUntil = CarbonImmutable::parse($mitra->mitra_access_until)->startOfDay();
        $periodStart = $accessUntil->greaterThanOrEqualTo($today) ? $accessUntil->addDay() : $today;
        $periodEnd = $periodStart->addMonthNoOverflow()->subDay();
        $dueDate = $accessUntil->greaterThan($today) ? $accessUntil : $today;

        for ($attempt = 1; ; $attempt++) {
            try {
                $invoice = DB::transaction(fn () => $this->createInvoice($mitra, $today, $periodStart, $periodEnd, $dueDate));

                break;
            } catch (UniqueConstraintViolationException $exception) {
                // Proses lain sudah menagih periode ini, atau nomor invoice bentrok.
                if ($existing = $mitra->mitraInvoices()->where('period_start', $periodStart)->first()) {
                    return $existing;
                }

                if ($attempt >= self::MAX_NUMBER_ATTEMPTS) {
                    throw $exception;
                }
            }
        }

        $this->notifier->invoiceIssued($invoice->setRelation('mitra', $mitra));

        return $invoice;
    }

    /**
     * Invoice aktivasi untuk mitra yang belum pernah membayar akses (`mitra_access_until` masih null), jatuh tempo hari ini.
     * Bila mitra masih punya invoice akses yang belum lunas, invoice itu yang dikembalikan sehingga aman dipanggil berulang.
     *
     * @throws LogicException bila mitra tidak dikenai biaya atau sudah pernah aktif.
     */
    public function issueInitial(User $mitra, CarbonImmutable $today): Invoice
    {
        if (! $this->isBillable($mitra) || $mitra->mitra_access_until !== null) {
            throw new LogicException('Invoice aktivasi hanya untuk mitra berbayar yang belum pernah aktif.');
        }

        if ($open = $this->openInvoice($mitra)) {
            return $open;
        }

        $today = $today->startOfDay();
        $periodEnd = $today->addMonthNoOverflow()->subDay();

        for ($attempt = 1; ; $attempt++) {
            try {
                $invoice = DB::transaction(fn () => $this->createInvoice($mitra, $today, $today, $periodEnd, $today));

                break;
            } catch (UniqueConstraintViolationException $exception) {
                if ($open = $this->openInvoice($mitra)) {
                    return $open;
                }

                if ($attempt >= self::MAX_NUMBER_ATTEMPTS) {
                    throw $exception;
                }
            }
        }

        $this->notifier->invoiceIssued($invoice->setRelation('mitra', $mitra));

        return $invoice;
    }

    /**
     * Model yang baru dibuat belum memuat default kolom `is_active` (true), jadi hanya false eksplisit yang dianggap nonaktif.
     */
    private function isBillable(User $mitra): bool
    {
        return $mitra->mitra_monthly_fee > 0 && $mitra->is_active !== false && $mitra->isMitra();
    }

    private function openInvoice(User $mitra): ?Invoice
    {
        return $mitra->mitraInvoices()
            ->whereIn('status', [InvoiceStatus::Unpaid, InvoiceStatus::Partial])
            ->oldest('id')
            ->first();
    }

    private function createInvoice(User $mitra, CarbonImmutable $today, CarbonImmutable $periodStart, CarbonImmutable $periodEnd, CarbonImmutable $dueDate): Invoice
    {
        $total = $mitra->mitra_monthly_fee;

        $invoice = Invoice::create([
            'invoice_number' => $this->numbers->nextNumber($today),
            'mitra_id' => $mitra->id,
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
            'type' => InvoiceItemType::MitraAccess,
            'description' => "Biaya akses mitra ({$periodStart->format('d/m/Y')} – {$periodEnd->format('d/m/Y')})",
            'quantity' => 1,
            'unit_price' => $total,
            'amount' => $total,
        ]);

        return $invoice;
    }
}
