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
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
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

        return ! $mitra->mitraInvoices()->extendingPast($accessUntil)->exists();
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

        // Proses lain sudah menagih periode ini: pakai invoice itu tanpa mengirim pesan lagi.
        $invoice = $this->numbers->createWithRetry(
            fn (): Invoice => $this->createInvoice($mitra, $today, $periodStart, $periodEnd, $dueDate),
            fn (): ?Invoice => $mitra->mitraInvoices()->where('period_start', $periodStart)->first(),
        );

        if (! $invoice->wasRecentlyCreated) {
            return $invoice;
        }

        $this->notifyIssued($invoice, $mitra);

        return $invoice;
    }

    /**
     * Invoice aktivasi untuk mitra yang belum pernah membayar akses (`mitra_access_until` masih null), jatuh tempo hari ini.
     * Bila mitra masih punya invoice akses yang belum lunas, invoice itu yang dikembalikan sehingga aman dipanggil berulang.
     * Invoice aktivasi hari ini yang sudah dibatalkan/dihapus diterbitkan ulang di baris yang sama dengan biaya saat ini.
     *
     * @throws LogicException bila mitra tidak dikenai biaya atau sudah pernah aktif.
     * @throws ValidationException bila invoice aktivasi hari ini sudah ada pembayarannya.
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

        $reissued = $this->reissueCancelledInitial($mitra, $today, $periodEnd);
        $invoice = $reissued ?? $this->numbers->createWithRetry(
            fn (): Invoice => $this->createInvoice($mitra, $today, $today, $periodEnd, $today),
            fn (): ?Invoice => $this->openInvoice($mitra),
        );

        if ($reissued === null && ! $invoice->wasRecentlyCreated) {
            return $invoice;
        }

        $this->notifyIssued($invoice, $mitra);

        return $invoice;
    }

    /**
     * Pesan WhatsApp invoice terbit dikirim setelah transaksi terluar commit (mis. simpan akun mitra di UserController):
     * antrean WhatsApp memakai cache lock pacer di database yang sama, jadi tidak boleh ditunggu selagi memegang kunci tulis.
     * Tanpa transaksi terbuka (job harian) langsung berjalan; bila transaksi pemanggil rollback, pesan tidak dikirim.
     */
    private function notifyIssued(Invoice $invoice, User $mitra): void
    {
        DB::afterCommit(fn () => $this->notifier->invoiceIssued($invoice->setRelation('mitra', $mitra)));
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

    /**
     * Invoice aktivasi yang dibatalkan atau dihapus hari ini tetap memesan pasangan unik (mitra_id, period_start). Daripada
     * bentrok, baris itu dibuka kembali sebagai tagihan baru dengan biaya saat ini. Null bila slot hari ini masih kosong.
     *
     * @throws ValidationException
     */
    private function reissueCancelledInitial(User $mitra, CarbonImmutable $today, CarbonImmutable $periodEnd): ?Invoice
    {
        return DB::transaction(function () use ($mitra, $today, $periodEnd): ?Invoice {
            $invoice = Invoice::withTrashed()
                ->where('mitra_id', $mitra->id)
                ->whereDate('period_start', $today->toDateString())
                ->lockForUpdate()
                ->first();

            if ($invoice === null) {
                return null;
            }

            if ($invoice->amount_paid > 0 || ($invoice->status !== InvoiceStatus::Cancelled && ! $invoice->trashed())) {
                throw ValidationException::withMessages(['invoice' => "Invoice aktivasi hari ini ({$invoice->invoice_number}) sudah ada pembayarannya; terbitkan ulang besok."]);
            }

            $total = $mitra->mitra_monthly_fee;

            if ($invoice->trashed()) {
                $invoice->restore();
            }

            $invoice->update([
                'period_end' => $periodEnd,
                'issue_date' => $today,
                'due_date' => $today,
                'subtotal' => $total,
                'total' => $total,
                'status' => InvoiceStatus::Unpaid,
                'paid_at' => null,
                'reminder_sent_at' => null,
                'due_reminder_sent_at' => null,
            ]);

            $invoice->items()->delete();
            $invoice->items()->create([
                'type' => InvoiceItemType::MitraAccess,
                'description' => $this->description($today, $periodEnd),
                'quantity' => 1,
                'unit_price' => $total,
                'amount' => $total,
            ]);

            return $invoice;
        });
    }

    private function createInvoice(User $mitra, CarbonImmutable $today, CarbonImmutable $periodStart, CarbonImmutable $periodEnd, CarbonImmutable $dueDate): Invoice
    {
        return $this->numbers->createFlatInvoice(
            ['mitra_id' => $mitra->id],
            $today,
            $periodStart,
            $periodEnd,
            $dueDate,
            $mitra->mitra_monthly_fee,
            InvoiceItemType::MitraAccess,
            $this->description($periodStart, $periodEnd),
        );
    }

    private function description(CarbonImmutable $periodStart, CarbonImmutable $periodEnd): string
    {
        return "Biaya akses mitra ({$periodStart->format('d/m/Y')} – {$periodEnd->format('d/m/Y')})";
    }
}
