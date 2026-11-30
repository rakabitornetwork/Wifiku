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
        $accessUntil = $current !== null && $current->greaterThan($invoice->period_end) ? $current : $invoice->period_end;

        // Aktivasi pertama, atau pembayaran yang datang setelah akhir periode invoice sudah lewat (mitra lama terkunci),
        // dihitung satu bulan penuh sejak dibayar agar akses langsung terbuka lagi, minimal sampai akhir periode invoice.
        if ($current === null || $accessUntil->lessThan(today())) {
            $accessUntil = collect([$accessUntil, today()->addMonthNoOverflow()->subDay()])->max();
        }

        $mitra->update(['mitra_access_until' => $accessUntil]);

        $this->notifier->accessExtended($mitra->refresh());
    }
}
