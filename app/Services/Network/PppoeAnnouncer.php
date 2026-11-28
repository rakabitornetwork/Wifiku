<?php

namespace App\Services\Network;

use App\Models\Customer;
use App\Models\Router;
use App\Services\Telegram\TelegramNotifier;
use Illuminate\Database\Eloquent\Collection;

/**
 * Memberi tahu admin (Telegram) tentang pelanggan yang terputus atau tersambung kembali. Sedikit pelanggan: satu
 * pesan per pelanggan. Banyak sekaligus (router restart, kabel utama putus): satu ringkasan agar chat tidak banjir.
 */
class PppoeAnnouncer
{
    /** Jumlah pelanggan dalam satu kejadian agar pesan diringkas menjadi satu. */
    public const SUMMARY_THRESHOLD = 3;

    public function __construct(private readonly TelegramNotifier $notifier) {}

    /**
     * @param  Collection<int, Customer>  $dropped
     * @param  Collection<int, Customer>  $recovered  pppoe_changed_at berisi waktu mulai putus untuk menghitung lamanya
     */
    public function announce(Router $router, Collection $dropped, Collection $recovered): void
    {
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
}
