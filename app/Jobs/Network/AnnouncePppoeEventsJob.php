<?php

namespace App\Jobs\Network;

use App\Enums\CustomerStatus;
use App\Models\Customer;
use App\Models\Router;
use App\Services\Network\PppoeAnnouncer;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Facades\Cache;

/**
 * Mengumumkan kejadian PPPoE yang terkumpul dalam beberapa detik terakhir untuk satu router. Satu job diantrekan
 * hanya saat penampung kosong, jadi kejadian yang datang saat job berjalan memicu job berikutnya sendiri.
 */
class AnnouncePppoeEventsJob implements ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 30;

    public function __construct(public Router $router) {}

    public static function bufferKey(Router $router): string
    {
        return 'pppoe-events:'.$router->id;
    }

    public function handle(PppoeAnnouncer $announcer): void
    {
        $key = self::bufferKey($this->router);

        /** @var list<array{id: int, online: bool, since: string|null, address: string|null}> $events */
        $events = Cache::lock($key.':lock', 5)->block(3, function () use ($key): array {
            $events = Cache::get($key, []);
            Cache::forget($key);

            return $events;
        });

        if ($events === []) {
            return;
        }

        $customers = Customer::query()
            ->whereIn('id', array_unique(array_column($events, 'id')))
            ->where('status', CustomerStatus::Active)
            ->with('odp:id,code,name')
            ->get()
            ->keyBy('id');

        $dropped = new Collection;
        $recovered = new Collection;

        foreach ($events as $event) {
            $customer = $customers->get($event['id']);

            if ($customer === null) {
                continue;
            }

            if ($event['online']) {
                $copy = $customer->replicate();
                $copy->setAttribute($copy->getKeyName(), $customer->getKey());
                $copy->setAttribute('pppoe_changed_at', $event['since'] ? CarbonImmutable::parse($event['since']) : null);
                $copy->setAttribute('pppoe_address', $event['address'] ?? $customer->pppoe_address);
                $recovered->push($copy);
            } else {
                $dropped->push($customer);
            }
        }

        $announcer->announce($this->router, $dropped, $recovered);
    }
}
