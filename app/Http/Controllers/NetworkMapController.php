<?php

namespace App\Http\Controllers;

use App\Enums\CustomerStatus;
use App\Enums\OutageStatus;
use App\Models\Customer;
use App\Models\Odp;
use App\Models\Router;
use Illuminate\Support\Collection;
use Inertia\Inertia;
use Inertia\Response;

class NetworkMapController extends Controller
{
    /**
     * Denah jaringan 3D: hanya kolom minimum, karena rincian pelanggan diambil saat rumahnya diklik.
     */
    public function __invoke(): Response
    {
        return Inertia::render('Topology/Network', [
            'routers' => fn (): Collection => Router::orderBy('id')->get(['id', 'name', 'status']),
            'odps' => fn (): Collection => Odp::query()
                ->withCount(['customers', 'outages as open_outages_count' => fn ($query) => $query->where('status', OutageStatus::Open)])
                ->orderBy('id')
                ->get()
                ->map->only(['id', 'code', 'name', 'total_ports', 'customers_count', 'open_outages_count']),
            'customers' => fn (): Collection => Customer::query()
                ->where('status', '!=', CustomerStatus::Inactive)
                ->with('router:id,status')
                ->orderBy('id')
                ->get(['id', 'customer_code', 'name', 'status', 'router_id', 'odp_id', 'pppoe_online'])
                ->map(fn (Customer $customer): array => [
                    ...$customer->only(['id', 'customer_code', 'name', 'status']),
                    'online' => $customer->router === null ? null : $customer->connectionState(),
                    // Router yang sudah dihapus tidak ikut dikirim, jadi pelanggannya dianggap tanpa router.
                    'router_id' => $customer->router?->id,
                    'odp_id' => $customer->odp_id,
                ]),
        ]);
    }
}
