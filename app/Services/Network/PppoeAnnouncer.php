<?php

namespace App\Services\Network;

use App\Models\Customer;
use App\Models\Router;
use App\Services\Telegram\TelegramNotifier;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;

/**
 * Memberi tahu admin (Telegram) tentang pelanggan yang terputus atau tersambung kembali. Sedikit pelanggan: satu
 * pesan per pelanggan. Banyak sekaligus (router restart, kabel utama putus): satu ringkasan agar chat tidak banjir.
 */
class PppoeAnnouncer
{
    /** Jumlah pelanggan dalam satu kejadian agar pesan diringkas menjadi satu. */
    public const SUMMARY_THRESHOLD = 3;

    /** Detik selama kejadian yang sama untuk pelanggan yang sama tidak diumumkan dua kali. */
    public const DEDUPE_SECONDS = 30;

    public function __construct(private readonly TelegramNotifier $notifier) {}

    /**
     * @param  Collection<int, Customer>  $dropped
     * @param  Collection<int, Customer>  $recovered  pppoe_changed_at berisi waktu mulai putus untuk menghitung lamanya
     */
    public function announce(Router $router, Collection $dropped, Collection $recovered): void
    {
        $before = [$dropped->count(), $recovered->count()];
        $dropped = $this->unannounced($dropped, 'down');
        $recovered = $this->unannounced($recovered, 'up');

        Log::info('PPPoE announce', ['router' => $router->id, 'dropped' => $dropped->pluck('id')->all(), 'recovered' => $recovered->pluck('id')->all(), 'suppressed' => [$before[0] - $dropped->count(), $before[1] - $recovered->count()]]);

        if ($dropped->count() >= self::SUMMARY_THRESHOLD) {
            $this->notifier->pppoeDropped($router, $dropped);
        } else {
            $dropped->each(fn (Customer $customer) => $this->notifier->customerDisconnected($router, $customer));
        }

        if ($recovered->count() >= self::SUMMARY_THRESHOLD) {
            $this->notifier->pppoeRecovered($router, $recovered);
        } else {
            $recovered->each(fn (Customer $customer) => $this->notifier->customerReconnected($router, $customer));
        }
    }

    /**
     * Pengaman terakhir: pelanggan yang arah kejadiannya sama sudah diumumkan dalam {@see self::DEDUPE_SECONDS} detik
     * terakhir dibuang, apa pun jalurnya (webhook ganda, pembacaan terjadwal, job yang diulang).
     *
     * @param  Collection<int, Customer>  $customers
     * @return Collection<int, Customer>
     */
    private function unannounced(Collection $customers, string $direction): Collection
    {
        return $customers->filter(fn (Customer $customer): bool => Cache::add("pppoe-announced:{$customer->getKey()}:{$direction}", true, self::DEDUPE_SECONDS))->values();
    }
}
