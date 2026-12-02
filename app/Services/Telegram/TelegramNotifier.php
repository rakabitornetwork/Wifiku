<?php

namespace App\Services\Telegram;

use App\Jobs\Notification\SendTelegramMessageJob;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Outage;
use App\Models\Router;
use App\Models\Voucher;
use App\Models\VpnAccount;
use App\Models\WhatsappMessage;
use App\Services\Settings\SettingService;
use Carbon\CarbonInterface;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Str;
use Throwable;

/**
 * Notifikasi peringatan untuk admin lewat Telegram. Setiap jenis punya saklar sendiri di Pengaturan dan hanya
 * diantrekan bila Telegram aktif; kegagalan di sini tidak boleh mengganggu proses yang memicunya.
 */
class TelegramNotifier
{
    public function __construct(
        private readonly TelegramClient $telegram,
        private readonly SettingService $settings,
    ) {}

    public function routerOffline(Router $router): void
    {
        $this->send('alert_router', "🔴 Router offline: {$router->name} ({$router->host})".($router->last_error ? "\n{$router->last_error}" : ''));
    }

    public function routerRecovered(Router $router, ?int $downMinutes): void
    {
        $this->send('alert_router', "🟢 Router pulih: {$router->name} ({$router->host})".($downMinutes !== null ? "\nSempat putus ±{$downMinutes} menit." : ''));
    }

    /**
     * Banyak pelanggan aktif terputus bersamaan pada satu router: indikasi gangguan jaringan, bukan sekadar ONT mati.
     *
     * @param  Collection<int, Customer>  $customers
     */
    public function pppoeDropped(Router $router, Collection $customers): void
    {
        $customers->load('odp:id,code,name');

        $byOdp = $customers->groupBy(fn (Customer $customer): string => $customer->odp ? "{$customer->odp->code} · {$customer->odp->name}" : 'Tanpa ODP')
            ->map(fn (Collection $group): int => $group->count())
            ->sortDesc()
            ->take(5)
            ->map(fn (int $count, string $odp): string => "• {$odp}: {$count} pelanggan")
            ->implode("\n");

        $this->send('alert_pppoe', implode("\n", [
            "📉 {$customers->count()} PELANGGAN TERPUTUS BERSAMAAN",
            '━━━━━━━━━━━━━━━━━━',
            "📡 Router: {$router->name}",
            '🕐 Waktu: '.$this->now(),
            '',
            '📍 Per ODP:',
            $byOdp,
            '',
            '👥 Pelanggan:',
            $this->nameList($customers),
        ]));
    }

    public function customerDisconnected(Router $router, Customer $customer): void
    {
        $this->send('alert_pppoe', implode("\n", [
            '🔴 PELANGGAN TERPUTUS',
            '━━━━━━━━━━━━━━━━━━',
            ...$this->customerDetails($router, $customer),
            '',
            '🕐 Waktu putus: '.$this->now(),
        ]));
    }

    public function customerReconnected(Router $router, Customer $customer): void
    {
        $lines = [
            '🟢 PELANGGAN TERSAMBUNG KEMBALI',
            '━━━━━━━━━━━━━━━━━━',
            ...$this->customerDetails($router, $customer),
        ];

        if ($customer->pppoe_address) {
            $lines[] = "🔗 IP: {$customer->pppoe_address}";
        }

        $lines[] = '';
        $lines[] = '🕐 Waktu tersambung: '.$this->now();

        if ($customer->pppoe_changed_at !== null) {
            $lines[] = '⏳ Putus sejak: '.$this->time($customer->pppoe_changed_at);
            $lines[] = '⏱ Lama putus: '.$this->downtime($customer);
        }

        $this->send('alert_pppoe', implode("\n", $lines));
    }

    /**
     * Banyak pelanggan tersambung kembali sekaligus, biasanya setelah gangguan pada router atau jalur utama pulih.
     *
     * @param  Collection<int, Customer>  $customers
     */
    public function pppoeRecovered(Router $router, Collection $customers): void
    {
        $this->send('alert_pppoe', implode("\n", [
            "📈 {$customers->count()} PELANGGAN TERSAMBUNG KEMBALI",
            '━━━━━━━━━━━━━━━━━━',
            "📡 Router: {$router->name}",
            '🕐 Waktu: '.$this->now(),
            '',
            '👥 Pelanggan:',
            $this->nameList($customers),
        ]));
    }

    /**
     * Identitas dan lokasi pelanggan untuk pesan PPPoE; baris yang datanya kosong dilewati.
     *
     * @return list<string>
     */
    private function customerDetails(Router $router, Customer $customer): array
    {
        $customer->loadMissing(['package:id,name', 'odp:id,code,name']);

        $odp = $customer->odp ? "{$customer->odp->code} · {$customer->odp->name}".($customer->odp_port ? " (port {$customer->odp_port})" : '') : null;
        $place = collect([$customer->address, $customer->village])->filter()->implode(', ');

        return collect([
            "👤 Nama: {$customer->name}",
            "🆔 ID: {$customer->customer_code}",
            "🔑 PPPoE: {$customer->pppoe_username}",
            $customer->package ? "📦 Paket: {$customer->package->name}" : null,
            "📡 Router: {$router->name}",
            $odp ? "📍 ODP: {$odp}" : null,
            $place !== '' ? "🏠 Alamat: {$place}" : null,
            $customer->whatsapp ? "📱 WhatsApp: {$customer->whatsapp}" : null,
        ])->filter()->values()->all();
    }

    /**
     * @param  Collection<int, Customer>  $customers
     */
    private function nameList(Collection $customers, int $limit = 10): string
    {
        $lines = $customers->take($limit)->map(fn (Customer $customer): string => "• {$customer->name} ({$customer->customer_code})");

        if ($customers->count() > $limit) {
            $lines->push('• dan '.($customers->count() - $limit).' lainnya');
        }

        return $lines->implode("\n");
    }

    private function now(): string
    {
        return $this->time(now());
    }

    private function time(CarbonInterface $moment): string
    {
        return $moment->copy()->timezone('Asia/Jakarta')->format('d/m/Y H:i:s').' WIB';
    }

    private function downtime(Customer $customer): string
    {
        $seconds = max(1, (int) $customer->pppoe_changed_at->diffInSeconds(now(), true));

        return match (true) {
            $seconds < 60 => "±{$seconds} detik",
            $seconds < 3600 => '±'.(int) round($seconds / 60).' menit',
            default => '±'.intdiv($seconds, 3600).' jam '.(int) round($seconds % 3600 / 60).' menit',
        };
    }

    /**
     * Voucher dipakai untuk pertama kali (login pertama di hotspot): satu pesan per voucher.
     */
    public function voucherActivated(Voucher $voucher): void
    {
        $voucher->loadMissing(['router:id,name', 'hotspotProfile:id,name,validity_minutes', 'voucherBatch:id,batch_code,server,reseller_id', 'voucherBatch.reseller:id,name']);
        $batch = $voucher->voucherBatch;
        $profile = $voucher->hotspotProfile;

        $this->send('alert_voucher', collect([
            '🎟 VOUCHER DIPAKAI',
            '━━━━━━━━━━━━━━━━━━',
            "🔖 Kode: {$voucher->code}",
            $profile ? "📦 Paket: {$profile->name}" : null,
            '💰 Harga: Rp '.number_format((float) $voucher->price, 0, ',', '.'),
            $profile ? '⏱ Masa aktif: '.$this->minutesLabel((int) $profile->validity_minutes) : null,
            '',
            "📡 Router: {$voucher->router->name}",
            '🌐 Server: '.($batch?->server ?: 'semua server'),
            $batch ? "🗂 Batch: {$batch->batch_code}" : null,
            $batch?->reseller ? "🤝 Agen: {$batch->reseller->name}" : null,
            $voucher->mac_address ? "💻 Perangkat (MAC): {$voucher->mac_address}" : null,
            '',
            '🕐 Dipakai: '.$this->now(),
            $voucher->expires_at ? '⏳ Berlaku sampai: '.$this->time($voucher->expires_at) : null,
        ])->filter(fn (?string $line): bool => $line !== null)->implode("\n"));
    }

    private function minutesLabel(int $minutes): string
    {
        return match (true) {
            $minutes % 1440 === 0 && $minutes >= 1440 => intdiv($minutes, 1440).' hari',
            $minutes % 60 === 0 && $minutes >= 60 => intdiv($minutes, 60).' jam',
            default => $minutes.' menit',
        };
    }

    public function outageOpened(Outage $outage): void
    {
        $outage->loadMissing('odp:id,code,name');
        $odp = $outage->odp ? "{$outage->odp->code} · {$outage->odp->name}" : 'ODP';

        $this->send('alert_outage', "⚠️ Gangguan baru: {$outage->title}\nLokasi: {$odp}");
    }

    /**
     * Isolir atau buka-isolir tidak berhasil setelah semua percobaan. Gagal membuka berarti pelanggan sudah bayar tetapi masih terputus.
     */
    public function isolationFailed(Customer $customer, bool $reopening, string $error): void
    {
        $customer->loadMissing('router:id,name');
        $router = $customer->router?->name ?? 'router';
        $headline = $reopening
            ? "🚨 Pelanggan sudah membayar tetapi GAGAL dibuka kembali: {$customer->name} ({$customer->customer_code})"
            : "🚫 Gagal mengisolir pelanggan: {$customer->name} ({$customer->customer_code})";

        $this->send('alert_isolation', "{$headline}
Router: {$router}
".Str::limit($error, 300).($reopening ? '
Buka manual di router atau coba lagi setelah router terjangkau.' : '
Isolir akan dicoba lagi pada penjadwalan berikutnya.'));
    }

    public function whatsappFailed(WhatsappMessage $message): void
    {
        $this->send('alert_whatsapp', "📵 Pesan WhatsApp gagal terkirim ke {$message->phone} (jenis: {$message->type->value}).".($message->error ? "\n{$message->error}" : ''));
    }

    /**
     * Ringkasan mingguan VPN Tunnel: tagihan yang belum lunas dan akun yang akan dihapus otomatis. Tidak dikirim bila keduanya kosong.
     *
     * @param  Collection<int, Invoice>  $unpaid  invoice VPN belum lunas, dengan relasi vpnAccount
     * @param  Collection<int, VpnAccount>  $deletions  akun yang dijadwalkan dihapus dalam tujuh hari ke depan
     */
    public function vpnWeeklyDigest(Collection $unpaid, Collection $deletions, int $deleteGraceMonths): void
    {
        if ($unpaid->isEmpty() && $deletions->isEmpty()) {
            return;
        }

        $lines = ['📅 PENGINGAT MINGGUAN VPN TUNNEL', '━━━━━━━━━━━━━━━━━━'];

        if ($unpaid->isNotEmpty()) {
            $overdue = $unpaid->filter(fn (Invoice $invoice): bool => $invoice->due_date->isBefore(today()))->count();
            $outstanding = $unpaid->sum(fn (Invoice $invoice): int => max(0, $invoice->total - $invoice->amount_paid));

            $lines[] = "💸 Tagihan belum lunas: {$unpaid->count()} (Rp ".number_format($outstanding, 0, ',', '.').')'.($overdue > 0 ? ", {$overdue} lewat jatuh tempo" : '');

            foreach ($unpaid->take(15) as $invoice) {
                $late = $invoice->due_date->isBefore(today()) ? ' ⚠️' : '';
                $lines[] = "• {$invoice->vpnAccount?->name} ({$invoice->vpnAccount?->username}) · Rp ".number_format(max(0, $invoice->total - $invoice->amount_paid), 0, ',', '.')." · tempo {$invoice->due_date->format('d/m/Y')}{$late}";
            }

            if ($unpaid->count() > 15) {
                $lines[] = '… dan '.($unpaid->count() - 15).' lainnya.';
            }

            $lines[] = '';
        }

        if ($deletions->isNotEmpty()) {
            $lines[] = "🗑 Akan dihapus otomatis dalam 7 hari (tidak diperpanjang {$deleteGraceMonths} bulan): {$deletions->count()}";

            foreach ($deletions->take(15) as $account) {
                $lines[] = "• {$account->name} ({$account->username}) · dihapus {$account->expires_at->copy()->addMonthsNoOverflow($deleteGraceMonths)->format('d/m/Y')}";
            }

            if ($deletions->count() > 15) {
                $lines[] = '… dan '.($deletions->count() - 15).' lainnya.';
            }

            $lines[] = '';
        }

        $lines[] = 'Catat pelunasan manual lewat menu Tagihan & Invoice bila pemilik sudah transfer.';

        $this->send('alert_vpn', implode("\n", $lines));
    }

    /**
     * Akun VPN yang baru saja dihapus otomatis karena tidak diperpanjang.
     */
    public function vpnAccountDeleted(VpnAccount $account): void
    {
        $this->send('alert_vpn', implode("\n", [
            '🗑 AKUN VPN DIHAPUS OTOMATIS',
            '━━━━━━━━━━━━━━━━━━',
            "Akun: {$account->name} ({$account->username})",
            'Masa berlaku habis: '.($account->expires_at?->format('d/m/Y') ?? '-'),
            'PPP secret dan port forward dicabut dari router server lewat antrean.',
        ]));
    }

    private function send(string $switch, string $text): void
    {
        try {
            if (! $this->telegram->isEnabled() || $this->settings->get('telegram', $switch) === '0') {
                return;
            }

            SendTelegramMessageJob::dispatch($text);
        } catch (Throwable) {
            // Notifikasi adalah tambahan; proses utama tetap berjalan.
        }
    }
}
