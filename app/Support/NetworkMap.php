<?php

namespace App\Support;

use App\Enums\CustomerStatus;
use App\Enums\OutageStatus;
use App\Models\Customer;
use App\Models\Odp;
use App\Models\Router;
use Illuminate\Support\Collection;

/**
 * Data denah jaringan untuk halaman Jaringan 3D dan layar monitor; hanya kolom minimum.
 */
class NetworkMap
{
    /**
     * @return Collection<int, Router>
     */
    public function routers(): Collection
    {
        return Router::orderBy('id')->get(['id', 'name', 'status']);
    }

    /**
     * @param  bool  $withNames  Nama ODP ditulis bebas (mis. "depan rumah Pak Budi"), jadi tidak untuk layar yang bisa dilihat tamu.
     * @return Collection<int, array<string, mixed>>
     */
    public function odps(bool $withNames): Collection
    {
        return Odp::query()
            ->withCount(['customers', 'outages as open_outages_count' => fn ($query) => $query->where('status', OutageStatus::Open)])
            ->orderBy('id')
            ->get()
            ->map->only(['id', 'code', ...($withNames ? ['name'] : []), 'total_ports', 'customers_count', 'open_outages_count']);
    }

    /**
     * @param  bool  $withIdentity  Nama dan kode hanya untuk halaman staf, tidak untuk layar yang bisa dilihat tamu.
     * @return Collection<int, array<string, mixed>>
     */
    public function customers(bool $withIdentity): Collection
    {
        $identity = $withIdentity ? ['customer_code', 'name'] : [];

        return Customer::query()
            ->where('status', '!=', CustomerStatus::Inactive)
            ->with('router:id,status')
            ->orderBy('id')
            ->get(['id', ...$identity, 'status', 'router_id', 'odp_id', 'pppoe_online'])
            ->map(fn (Customer $customer): array => [
                ...$customer->only(['id', ...$identity, 'status']),
                'online' => $customer->router === null ? null : $customer->connectionState(),
                // Router yang sudah dihapus tidak ikut dikirim, jadi pelanggannya dianggap tanpa router.
                'router_id' => $customer->router?->id,
                'odp_id' => $customer->odp_id,
            ]);
    }
}
