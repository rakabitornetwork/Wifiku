<?php

namespace App\Http\Controllers;

use App\Enums\CustomerStatus;
use App\Enums\RouterStatus;
use App\Models\Customer;
use App\Models\Router;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Pelanggan aktif yang tidak punya sesi PPPoE di router menurut pembacaan terakhir. Pelanggan di router yang
 * sedang offline tidak dicantumkan karena datanya basi; jumlahnya diberikan terpisah sebagai catatan.
 */
class CustomerOfflineController extends Controller
{
    public function __invoke(Request $request): Response
    {
        $search = trim((string) $request->query('search'));
        $routerId = $request->integer('router_id') ?: null;

        $offline = Customer::query()
            ->where('status', CustomerStatus::Active)
            ->where('pppoe_online', false)
            ->whereHas('router', fn ($query) => $query->where('status', RouterStatus::Online));

        $customers = (clone $offline)
            ->with(['router:id,name', 'odp:id,code,name'])
            ->when($routerId, fn ($query) => $query->where('router_id', $routerId))
            ->when($search !== '', fn ($query) => $query->where(function ($query) use ($search) {
                $query->where('name', 'like', "%{$search}%")
                    ->orWhere('customer_code', 'like', "%{$search}%")
                    ->orWhere('pppoe_username', 'like', "%{$search}%")
                    ->orWhere('whatsapp', 'like', "%{$search}%");
            }))
            ->orderByDesc('pppoe_changed_at')
            ->orderBy('name')
            ->paginate($this->perPage(15), ['id', 'customer_code', 'name', 'whatsapp', 'pppoe_username', 'router_id', 'odp_id', 'pppoe_changed_at'])
            ->withQueryString();

        $customers->setCollection($customers->getCollection()->map(fn (Customer $customer): array => [
            'id' => $customer->id,
            'customer_code' => $customer->customer_code,
            'name' => $customer->name,
            'whatsapp' => $customer->whatsapp,
            'pppoe_username' => $customer->pppoe_username,
            'router' => $customer->router?->name,
            'odp' => $customer->odp ? "{$customer->odp->code} · {$customer->odp->name}" : null,
            'since' => $customer->pppoe_changed_at?->toIso8601String(),
        ]));

        return Inertia::render('Customers/Offline', [
            'customers' => $customers,
            'filters' => ['search' => $search, 'router_id' => $routerId ? (string) $routerId : ''],
            'routers' => Router::query()->orderBy('name')->get(['id', 'name']),
            'summary' => [
                'offline' => (clone $offline)->count(),
                'tracked' => Customer::query()->where('status', CustomerStatus::Active)->whereNotNull('pppoe_online')->whereHas('router', fn ($query) => $query->where('status', RouterStatus::Online))->count(),
                'unreachable_routers' => Customer::query()->where('status', CustomerStatus::Active)->where('pppoe_online', false)->whereHas('router', fn ($query) => $query->where('status', RouterStatus::Offline))->count(),
            ],
        ]);
    }
}
