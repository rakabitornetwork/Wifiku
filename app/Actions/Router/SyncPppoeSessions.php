<?php

namespace App\Actions\Router;

use App\Enums\CustomerStatus;
use App\Models\Customer;
use App\Models\Router;
use App\Services\Mikrotik\MikrotikService;
use App\Services\Telegram\TelegramNotifier;
use Illuminate\Database\Eloquent\Collection;

/**
 * Menyimpan status sesi PPPoE (tersambung/terputus) tiap pelanggan dari /ppp/active router, lalu memberi tahu
 * admin bila banyak pelanggan aktif terputus sekaligus. Pembaruan lewat query builder agar updated_at pelanggan
 * tidak ikut berubah (dipakai SyncIsolationStatusJob) dan Audit Log tidak penuh dengan noise.
 */
class SyncPppoeSessions
{
    /** Jumlah pelanggan aktif yang terputus dalam satu pembacaan agar admin diberi peringatan. */
    public const ALERT_THRESHOLD = 3;

    public function __construct(private readonly TelegramNotifier $notifier) {}

    /**
     * @return int jumlah pelanggan aktif yang baru terputus pada pembacaan ini
     */
    public function handle(Router $router): int
    {
        $sessions = MikrotikService::forRouter($router)->activePppSessions();
        $now = now();

        /** @var Collection<int, Customer> $dropped */
        $dropped = new Collection;
        /** @var Collection<int, Customer> $recovered */
        $recovered = new Collection;

        Customer::query()
            ->where('router_id', $router->id)
            ->whereIn('status', [CustomerStatus::Active, CustomerStatus::Isolated])
            ->whereNotNull('pppoe_username')
            ->select(['id', 'name', 'customer_code', 'odp_id', 'status', 'pppoe_username', 'pppoe_online', 'pppoe_address', 'pppoe_changed_at'])
            ->chunkById(200, function ($customers) use ($sessions, $now, &$dropped, &$recovered): void {
                foreach ($customers as $customer) {
                    $session = $sessions[$customer->pppoe_username] ?? null;
                    $online = $session !== null;
                    $address = $session['address'] ?? null;

                    if ($customer->pppoe_online === $online && $customer->pppoe_address === $address) {
                        continue;
                    }

                    $changed = $customer->pppoe_online !== $online;

                    $values = ['pppoe_online' => $online, 'pppoe_address' => $address];

                    if ($changed) {
                        $values['pppoe_changed_at'] = $now;
                    }

                    Customer::query()->whereKey($customer->id)->toBase()->update($values);

                    if ($customer->pppoe_online === true && ! $online && $customer->status === CustomerStatus::Active) {
                        $dropped->push($customer);
                    }

                    if ($customer->pppoe_online === false && $online && $customer->status === CustomerStatus::Active) {
                        $recovered->push($customer);
                    }
                }
            });

        $this->announce($router, $dropped, $recovered);

        return $dropped->count();
    }

    /**
     * Sedikit pelanggan: satu pesan per pelanggan. Banyak sekaligus (router restart, kabel utama putus): satu ringkasan
     * agar chat admin tidak banjir.
     *
     * @param  Collection<int, Customer>  $dropped
     * @param  Collection<int, Customer>  $recovered
     */
    private function announce(Router $router, Collection $dropped, Collection $recovered): void
    {
        if ($dropped->count() >= self::ALERT_THRESHOLD) {
            $this->notifier->pppoeDropped($router, $dropped);
        } else {
            $dropped->each(fn (Customer $customer) => $this->notifier->customerDisconnected($router, $customer));
        }

        if ($recovered->count() >= self::ALERT_THRESHOLD) {
            $this->notifier->pppoeRecovered($router, $recovered);
        } else {
            $recovered->each(fn (Customer $customer) => $this->notifier->customerReconnected($router, $customer));
        }
    }
}
