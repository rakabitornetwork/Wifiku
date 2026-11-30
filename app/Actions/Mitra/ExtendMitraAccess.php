<?php

namespace App\Actions\Mitra;

use App\Models\Invoice;
use App\Services\Whatsapp\MitraNotifier;

/**
 * Memperpanjang masa akses Mitra Penagih setelah invoice biaya aksesnya lunas.
 */
class ExtendMitraAccess
{
    public function __construct(private readonly MitraNotifier $notifier) {}

    public function handle(Invoice $invoice): void
    {
        $mitra = $invoice->mitra;

        if ($mitra === null) {
            return;
        }

        $current = $mitra->mitra_access_until;

        // Aktivasi pertama dihitung satu bulan penuh sejak dibayar (bukan sejak invoice terbit), minimal sampai akhir periode invoice.
        $accessUntil = $current === null
            ? collect([$invoice->period_end, today()->addMonthNoOverflow()->subDay()])->max()
            : ($invoice->period_end->greaterThan($current) ? $invoice->period_end : $current);

        $mitra->update(['mitra_access_until' => $accessUntil]);

        $this->notifier->accessExtended($mitra->refresh());
    }
}
