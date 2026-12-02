<?php

namespace App\Jobs\Vpn;

use App\Actions\Vpn\DeleteVpnAccount;
use App\Enums\VpnAccountStatus;
use App\Models\VpnAccount;
use App\Services\Telegram\TelegramNotifier;
use App\Services\Whatsapp\VpnNotifier;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Log;

/**
 * Menghapus akun VPN yang tidak diperpanjang selama satu bulan sejak masa berlakunya habis.
 *
 * Hanya akun yang dimatikan otomatis karena kedaluwarsa. Pembayaran memperpanjang `expires_at`, jadi akun yang sudah
 * dibayar tidak pernah terpilih; akun yang dinonaktifkan manual oleh admin dan akun menunggu bayar (pending) juga tidak
 * disentuh. Akun yang masih punya transaksi online berlaku atau tagihan dibayar sebagian dilewati sampai hari berikutnya.
 */
class DeleteLapsedVpnAccountsJob implements ShouldQueue
{
    use Queueable;

    /**
     * Berapa bulan sejak masa berlaku habis sebelum akun yang belum dibayar dihapus.
     */
    public const GRACE_MONTHS = 1;

    public int $tries = 1;

    public int $timeout = 120;

    public function handle(DeleteVpnAccount $delete, VpnNotifier $notifier, TelegramNotifier $telegram): void
    {
        self::lapsedBy(CarbonImmutable::today())
            ->with('server:id,router_id')
            ->each(function (VpnAccount $account) use ($delete, $notifier, $telegram): void {
                $problem = $delete->handle($account);

                if ($problem !== null) {
                    Log::info("Akun VPN {$account->username} belum dihapus otomatis: {$problem}");

                    return;
                }

                $notifier->deletedForNonPayment($account);
                $telegram->vpnAccountDeleted($account);
            });
    }

    /**
     * Akun yang masa berlakunya sudah lewat satu bulan pada $day dan masih mati karena kedaluwarsa.
     *
     * @return Builder<VpnAccount>
     */
    public static function lapsedBy(CarbonImmutable $day): Builder
    {
        return VpnAccount::query()
            ->where('status', VpnAccountStatus::Disabled)
            ->whereNotNull('auto_disabled_at')
            ->whereDate('expires_at', '<=', $day->subMonthsNoOverflow(self::GRACE_MONTHS)->toDateString());
    }
}
