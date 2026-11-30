<?php

namespace App\Jobs\Billing;

use App\Models\User;
use App\Services\Mitra\MitraInvoiceGenerator;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Collection;

/**
 * Dijalankan harian: menerbitkan tagihan perpanjangan biaya akses untuk Mitra Penagih yang masa aksesnya hampir habis.
 */
class GenerateMitraInvoicesJob implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 120;

    public function handle(MitraInvoiceGenerator $generator): void
    {
        $today = CarbonImmutable::today();

        User::role(Permissions::MITRA_ROLE)
            ->with('roles')
            ->where('is_active', true)
            ->whereNotNull('mitra_access_until')
            ->where('mitra_monthly_fee', '>', 0)
            ->chunkById(200, function (Collection $mitras) use ($generator, $today): void {
                foreach ($mitras as $mitra) {
                    $generator->generateFor($mitra, $today);
                }
            });
    }
}
