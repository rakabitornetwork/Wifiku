<?php

use App\Enums\AssetStatus;
use App\Enums\AssetType;
use App\Enums\RouterStatus;
use App\Jobs\Billing\GenerateMitraInvoicesJob;
use App\Jobs\Billing\GenerateMonthlyInvoicesJob;
use App\Jobs\Billing\GenerateVpnInvoicesJob;
use App\Jobs\Billing\SendDueDateRemindersJob;
use App\Jobs\Billing\SendInvoiceRemindersJob;
use App\Jobs\Billing\SendPromiseRemindersJob;
use App\Jobs\GenieAcs\FetchOntRxPowerJob;
use App\Jobs\Network\CheckRouterStatusJob;
use App\Jobs\Network\ProcessOverdueCustomersJob;
use App\Jobs\Network\SyncIsolationStatusJob;
use App\Jobs\Network\SyncPppoeSessionsJob;
use App\Jobs\Voucher\ExpireVouchersJob;
use App\Jobs\Vpn\DeleteLapsedVpnAccountsJob;
use App\Jobs\Vpn\ExpirePendingVpnAccountsJob;
use App\Jobs\Vpn\ExpireVpnAccountsJob;
use App\Jobs\Vpn\SendVpnWeeklyReminderJob;
use App\Models\Asset;
use App\Models\CustomerDailyUsage;
use App\Models\CustomerUsage;
use App\Models\Router;
use App\Services\GenieAcs\GenieAcsService;
use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Billing: invoice siklus berjalan terbit pukul 08.00 (pesan tagihan tidak masuk tengah malam), isolir tunggakan lewat tengah malam,
// lalu pengingat H-3, janji bayar, dan hari jatuh tempo di jam kerja.
Schedule::job(new GenerateMonthlyInvoicesJob)->dailyAt('08:00')->name('generate-invoices')->onOneServer()->withoutOverlapping(60);
Schedule::job(new GenerateMitraInvoicesJob)->dailyAt('08:00')->name('generate-mitra-invoices')->onOneServer()->withoutOverlapping(60);
Schedule::job(new ProcessOverdueCustomersJob)->dailyAt('00:30')->name('auto-isolir')->onOneServer()->withoutOverlapping(60);
Schedule::job(new SendInvoiceRemindersJob)->dailyAt('09:00')->name('invoice-reminders')->onOneServer()->withoutOverlapping(60);
Schedule::job(new SendPromiseRemindersJob)->dailyAt('09:05')->name('promise-reminders')->onOneServer()->withoutOverlapping(60);
Schedule::job(new SendDueDateRemindersJob)->dailyAt('09:10')->name('due-date-reminders')->onOneServer()->withoutOverlapping(60);

// Jaringan: status router dan voucher hotspot kedaluwarsa.
Schedule::call(function (): void {
    Router::query()->each(fn (Router $router) => CheckRouterStatusJob::dispatch($router));
})->everyFiveMinutes()->name('check-routers')->onOneServer();

// Status pelanggan disamakan dengan profile PPP di router (dua arah); router offline dilewati.
Schedule::call(function (): void {
    Router::query()->where('status', RouterStatus::Online)->each(fn (Router $router) => SyncIsolationStatusJob::dispatch($router));
})->everyFiveMinutes()->name('sync-isolation-status')->onOneServer();

// Status online/offline PPPoE tiap pelanggan dibaca tiap menit dari router yang terjangkau.
Schedule::call(function (): void {
    Router::query()->where('status', RouterStatus::Online)->each(fn (Router $router) => SyncPppoeSessionsJob::dispatch($router));
})->everyMinute()->name('sync-pppoe-sessions')->onOneServer();

// Pemakaian harian lama dibuang; total bulanan tetap tersimpan di customer_usages.
Schedule::call(function (): void {
    CustomerDailyUsage::query()->where('date', '<', now(CustomerUsage::TIMEZONE)->subDays(CustomerDailyUsage::RETENTION_DAYS)->toDateString())->delete();
})->dailyAt('03:15')->name('prune-daily-usages')->onOneServer();

Schedule::job(new ExpireVouchersJob)->everyFiveMinutes()->name('expire-vouchers')->onOneServer();

// TR-069: redaman optik ONT terpasang, hanya bila GenieACS sudah dikonfigurasi.
Schedule::call(function (): void {
    Asset::query()
        ->where('type', AssetType::Ont)
        ->where('status', AssetStatus::Installed)
        ->each(fn (Asset $asset) => FetchOntRxPowerJob::dispatch($asset));
})->hourly()->name('fetch-ont-rx-power')->onOneServer()->when(fn (): bool => app(GenieAcsService::class)->isConfigured());

// VPN Tunnel: tagihan perpanjangan terbit menjelang masa berlaku habis (sebelum pengecekan kedaluwarsa).
Schedule::job(new GenerateVpnInvoicesJob)->dailyAt('08:05')->name('generate-vpn-invoices')->onOneServer()->withoutOverlapping(60);

// VPN Tunnel: akun buatan member yang tidak dibayar 3 hari dibersihkan agar kuota dan IP-nya bebas.
Schedule::job(new ExpirePendingVpnAccountsJob)->dailyAt('00:25')->name('expire-pending-vpn-accounts')->onOneServer()->withoutOverlapping(60);

// VPN Tunnel: akun yang lewat masa aktif dinonaktifkan dan diputus dari router server.
Schedule::job(new ExpireVpnAccountsJob)->dailyAt('00:20')->name('expire-vpn-accounts')->onOneServer()->withoutOverlapping(60);

// VPN Tunnel: akun yang tidak diperpanjang satu bulan sejak masa berlakunya habis dihapus (sesudah pemutusan harian).
Schedule::job(new DeleteLapsedVpnAccountsJob)->dailyAt('00:30')->name('delete-lapsed-vpn-accounts')->onOneServer()->withoutOverlapping(60);

// VPN Tunnel: pengingat mingguan ke Telegram admin (tagihan belum lunas dan akun yang akan dihapus).
Schedule::job(new SendVpnWeeklyReminderJob)->weeklyOn(1, '08:30')->name('vpn-weekly-reminder')->onOneServer()->withoutOverlapping(60);

// Catatan job gagal lebih dari 2 hari dibuang agar database tidak membengkak.
Schedule::command('queue:prune-failed --hours=48')->dailyAt('03:30')->name('prune-failed-jobs')->onOneServer();
