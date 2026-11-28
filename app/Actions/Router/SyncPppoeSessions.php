<?php

namespace App\Actions\Router;

use App\Enums\CustomerStatus;
use App\Models\Customer;
use App\Models\Router;
use App\Services\Mikrotik\MikrotikService;
use App\Services\Network\PppoeAnnouncer;
use Illuminate\Database\Eloquent\Collection;

/**
 * Menyimpan status sesi PPPoE (tersambung/terputus) tiap pelanggan dari /ppp/active router, lalu memberi tahu
 * admin bila banyak pelanggan aktif terputus sekaligus. Pembaruan lewat query builder agar updated_at pelanggan
 * tidak ikut berubah (dipakai SyncIsolationStatusJob) dan Audit Log tidak penuh dengan noise.
 */
class SyncPppoeSessions
{
    public function __construct(private readonly PppoeAnnouncer $announcer) {}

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
            ->select(['id', 'name', 'customer_code', 'whatsapp', 'address', 'village', 'package_id', 'odp_id', 'odp_port', 'status', 'pppoe_username', 'pppoe_online', 'pppoe_address', 'pppoe_changed_at'])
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

        $this->announcer->announce($router, $dropped, $recovered);

        return $dropped->count();
    }
}
