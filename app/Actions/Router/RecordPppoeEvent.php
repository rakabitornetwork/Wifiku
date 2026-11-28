<?php

namespace App\Actions\Router;

use App\Enums\CustomerStatus;
use App\Jobs\Network\AnnouncePppoeEventsJob;
use App\Models\Customer;
use App\Models\Router;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Log;

/**
 * Mencatat satu kejadian on-up / on-down dari router ke pelanggan terkait. Kejadian dipercaya langsung (bukan
 * dibaca ulang dari /ppp/active), karena pelanggan yang disambungkan ulang dalam hitungan detik tidak akan
 * terlihat putus lagi saat daftar sesi dibaca. Pemberitahuan ditunda beberapa detik dan dikumpulkan agar banyak
 * kejadian sekaligus (mis. router baru menyala) diringkas.
 */
class RecordPppoeEvent
{
    /** Detik jeda sebelum kejadian terkumpul diumumkan. */
    public const SETTLE_SECONDS = 5;

    public function handle(Router $router, Customer $customer, bool $online, ?string $address = null): void
    {
        $wasOnline = $customer->pppoe_online;
        $previousChange = $customer->pppoe_changed_at;

        $updated = Customer::query()
            ->whereKey($customer->id)
            ->where(fn ($query) => $query->whereNull('pppoe_online')->orWhere('pppoe_online', ! $online))
            ->toBase()
            ->update(['pppoe_online' => $online, 'pppoe_changed_at' => now(), ...($online ? ($address !== null ? ['pppoe_address' => $address] : []) : ['pppoe_address' => null])]);

        Log::info('PPPoE webhook', ['router' => $router->id, 'customer' => $customer->id, 'event' => $online ? 'up' : 'down', 'state_changed' => $updated === 1]);

        if ($updated === 0 || $customer->status !== CustomerStatus::Active) {
            return;
        }

        // Putus selalu patut dikabarkan; tersambung hanya bila sebelumnya diketahui putus.
        if ($online && $wasOnline !== false) {
            return;
        }

        $this->push($router, ['id' => $customer->id, 'online' => $online, 'since' => $previousChange?->toIso8601String(), 'address' => $online ? $address : null]);
    }

    /**
     * @param  array{id: int, online: bool, since: string|null, address: string|null}  $event
     */
    private function push(Router $router, array $event): void
    {
        $key = AnnouncePppoeEventsJob::bufferKey($router);

        $wasEmpty = Cache::lock($key.':lock', 5)->block(3, function () use ($key, $event): bool {
            $buffer = Cache::get($key, []);
            Cache::put($key, [...$buffer, $event], 300);

            return $buffer === [];
        });

        if ($wasEmpty) {
            AnnouncePppoeEventsJob::dispatch($router)->delay(now()->addSeconds(self::SETTLE_SECONDS));
        }
    }
}
