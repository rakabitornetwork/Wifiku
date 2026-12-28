<?php

namespace App\Support;

use App\Enums\CustomerStatus;
use App\Enums\OutageStatus;
use App\Enums\RouterStatus;
use App\Models\Customer;
use App\Models\Outage;
use App\Models\Router;
use Carbon\CarbonImmutable;
use Illuminate\Support\Collection;

/**
 * Masalah jaringan yang sedang berlangsung untuk layar monitor, yang terbaru lebih dulu.
 *
 * @phpstan-type Alert array{type: string, router_id: int|null, label: string, count: int|null, since: string}
 */
class NetworkAlerts
{
    private const MASS_DROP_CUSTOMERS = 5;

    private const MASS_DROP_MINUTES = 10;

    /**
     * @return Collection<int, Alert>
     */
    public function current(): Collection
    {
        return collect()
            ->concat($this->offlineRouters())
            ->concat($this->massDrops())
            ->concat($this->openOutages())
            ->sortByDesc('since')
            ->values();
    }

    /**
     * @return Collection<int, Alert>
     */
    private function offlineRouters(): Collection
    {
        return Router::query()
            ->where('status', RouterStatus::Offline)
            ->get(['id', 'name', 'offline_since', 'last_checked_at'])
            ->map(fn (Router $router): array => $this->alert('router_down', $router->id, $router->name, null, $router->offline_since ?? $router->last_checked_at ?? now()))
            ->toBase();
    }

    /**
     * Hanya router online: bila routernya mati, pelanggan yang ikut putus sudah terwakili oleh masalah router itu.
     *
     * @return Collection<int, Alert>
     */
    private function massDrops(): Collection
    {
        $drops = Customer::query()
            ->where('status', CustomerStatus::Active)
            ->where('pppoe_online', false)
            ->where('pppoe_changed_at', '>=', now()->subMinutes(self::MASS_DROP_MINUTES))
            // Pelanggan yang baru dibuat atau diimpor tercatat "berubah" saat pertama dipantau, padahal belum pernah online.
            ->where('created_at', '<', now()->subMinutes(self::MASS_DROP_MINUTES))
            ->groupBy('router_id')
            ->havingRaw('count(*) >= ?', [self::MASS_DROP_CUSTOMERS])
            ->selectRaw('router_id, count(*) as dropped, min(pppoe_changed_at) as since')
            ->toBase()
            ->get()
            ->keyBy('router_id');

        return Router::query()
            ->where('status', RouterStatus::Online)
            ->whereKey($drops->keys())
            ->get(['id', 'name'])
            ->map(fn (Router $router): array => $this->alert('mass_drop', $router->id, $router->name, (int) $drops[$router->id]->dropped, CarbonImmutable::parse($drops[$router->id]->since)))
            ->toBase();
    }

    /**
     * Judul gangguan ditulis bebas dan bisa memuat nama pelanggan, jadi hanya kode ODP yang dikirim.
     *
     * @return Collection<int, Alert>
     */
    private function openOutages(): Collection
    {
        return Outage::query()
            ->where('status', OutageStatus::Open)
            ->with('odp:id,code,router_id')
            ->get(['id', 'odp_id', 'created_at'])
            ->map(fn (Outage $outage): array => $this->alert('odp_outage', $outage->odp->router_id, $outage->odp->code, null, $outage->created_at))
            ->toBase();
    }

    /**
     * @return Alert
     */
    private function alert(string $type, ?int $routerId, string $label, ?int $count, \DateTimeInterface $since): array
    {
        return ['type' => $type, 'router_id' => $routerId, 'label' => $label, 'count' => $count, 'since' => CarbonImmutable::instance($since)->utc()->toIso8601String()];
    }
}
