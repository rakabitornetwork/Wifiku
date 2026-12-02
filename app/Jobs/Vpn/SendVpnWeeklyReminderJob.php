<?php

namespace App\Jobs\Vpn;

use App\Enums\InvoiceStatus;
use App\Models\Invoice;
use App\Services\Telegram\TelegramNotifier;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;

/**
 * Pengingat mingguan ke Telegram admin: tagihan VPN yang belum lunas dan akun yang akan dihapus otomatis minggu ini.
 */
class SendVpnWeeklyReminderJob implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 60;

    public function handle(TelegramNotifier $telegram): void
    {
        $today = CarbonImmutable::today();

        $unpaid = Invoice::query()
            ->with('vpnAccount:id,name,username')
            ->whereNotNull('vpn_account_id')
            ->whereIn('status', [InvoiceStatus::Unpaid, InvoiceStatus::Partial])
            ->orderBy('due_date')
            ->get();

        // Akun yang hari penghapusannya jatuh dalam 7 hari ke depan: lewat satu bulan pada hari itu, tetapi belum pada hari ini.
        $deletions = DeleteLapsedVpnAccountsJob::lapsedBy($today->addDays(7))
            ->whereNotIn('id', DeleteLapsedVpnAccountsJob::lapsedBy($today->subDay())->select('id'))
            ->orderBy('expires_at')
            ->get();

        $telegram->vpnWeeklyDigest($unpaid, $deletions, DeleteLapsedVpnAccountsJob::GRACE_MONTHS);
    }
}
