<?php

namespace App\Http\Controllers;

use App\Enums\AssetType;
use App\Enums\CustomerStatus;
use App\Enums\InvoiceStatus;
use App\Enums\OutageStatus;
use App\Enums\RouterStatus;
use App\Http\Requests\UpdateCableRouteRequest;
use App\Http\Requests\UpdateCustomerLocationRequest;
use App\Http\Requests\UpdateOdpLocationRequest;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Odp;
use App\Models\Router;
use App\Support\Permissions;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class TopologyController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('Topology/Index', [
            'odps' => Odp::query()
                ->with('router:id,name')
                ->withCount(['customers', 'outages as open_outages_count' => fn ($query) => $query->where('status', OutageStatus::Open)])
                ->orderBy('name')
                ->get(),
            // Hanya kolom minimum untuk pin peta; pelanggan tanpa koordinat tidak ikut.
            'customers' => Customer::query()
                ->whereNotNull('latitude')
                ->whereNotNull('longitude')
                ->where('status', '!=', CustomerStatus::Inactive)
                ->with('router:id,status')
                ->get(['id', 'customer_code', 'name', 'latitude', 'longitude', 'status', 'odp_id', 'cable_path', 'router_id', 'pppoe_online'])
                ->map(fn (Customer $customer): array => [
                    ...$customer->only(['id', 'customer_code', 'name', 'latitude', 'longitude', 'status', 'odp_id', 'cable_path']),
                    'online' => $this->onlineState($customer),
                ]),
            'routers' => Router::orderBy('name')->get(['id', 'name']),
        ]);
    }

    /**
     * Ringkasan pelanggan untuk popup peta; diambil saat pin diklik agar data online dan tagihan selalu terbaru.
     * Tagihan hanya dikirim kepada pengguna yang boleh melihat invoice.
     */
    public function customerSummary(Request $request, Customer $customer): JsonResponse
    {
        $customer->load([
            'package:id,name,price',
            'odp:id,code',
            'router:id,name,status',
            'mitra:id,name',
            'assets' => fn ($query) => $query->where('type', AssetType::Ont)->latest('id'),
        ]);
        $ont = $customer->assets->first();
        $routerReachable = $this->routerReachable($customer);

        return response()->json([
            'customer_code' => $customer->customer_code,
            'name' => $customer->name,
            'status' => $customer->status->value,
            'online' => $this->onlineState($customer),
            'online_changed_at' => $routerReachable ? $customer->pppoe_changed_at?->toIso8601String() : null,
            'pppoe_username' => $customer->pppoe_username,
            'pppoe_address' => $routerReachable ? $customer->pppoe_address : null,
            'whatsapp' => $customer->whatsapp,
            'address' => collect([$customer->address, $customer->village])->filter()->implode(', '),
            'package' => $customer->package?->only(['name', 'price']),
            'router' => $customer->router?->name,
            'odp' => $customer->odp?->code,
            'odp_port' => $customer->odp_port,
            'ont' => $ont === null ? null : [
                'serial_number' => $ont->serial_number,
                'rx_power' => $ont->last_rx_power === null ? null : (float) $ont->last_rx_power,
            ],
            'mitra' => $customer->mitra?->name,
            'promise_to_pay_until' => $customer->promise_to_pay_until?->isBefore(today()) === false ? $customer->promise_to_pay_until->toDateString() : null,
            'billing' => $request->user()->can(Permissions::INVOICES_VIEW) ? $this->outstandingSummary($customer) : null,
        ]);
    }

    /**
     * Status koneksi PPPoE; null bila belum terpantau atau router mati, karena data terakhirnya tidak bisa dipercaya.
     */
    private function onlineState(Customer $customer): ?bool
    {
        return $this->routerReachable($customer) ? $customer->pppoe_online : null;
    }

    private function routerReachable(Customer $customer): bool
    {
        return $customer->router?->status !== RouterStatus::Offline;
    }

    /**
     * @return array{outstanding: int, count: int, oldest_due_date: string|null}
     */
    private function outstandingSummary(Customer $customer): array
    {
        $invoices = $customer->invoices()
            ->whereIn('status', [InvoiceStatus::Unpaid, InvoiceStatus::Partial])
            ->get(['id', 'total', 'amount_paid', 'due_date']);

        return [
            'outstanding' => (int) $invoices->sum(fn (Invoice $invoice): int => max(0, $invoice->total - $invoice->amount_paid)),
            'count' => $invoices->count(),
            'oldest_due_date' => $invoices->min('due_date')?->toDateString(),
        ];
    }

    /**
     * Simpan titik belok kabel agar garis ODP → pelanggan mengikuti jalan.
     */
    public function updateCableRoute(UpdateCableRouteRequest $request, Customer $customer): RedirectResponse
    {
        $path = collect($request->validated('path') ?? [])
            ->map(fn (array $point): array => [round((float) $point[0], 7), round((float) $point[1], 7)])
            ->values()
            ->all();

        $customer->update(['cable_path' => $path === [] ? null : $path]);

        return back();
    }

    /**
     * Simpan titik ODP yang digeser pada peta.
     */
    public function updateOdpLocation(UpdateOdpLocationRequest $request, Odp $odp): RedirectResponse
    {
        $odp->update([
            'latitude' => round((float) $request->validated('latitude'), 7),
            'longitude' => round((float) $request->validated('longitude'), 7),
        ]);

        return back();
    }

    /**
     * Simpan titik pelanggan yang digeser atau dipasang pada peta, beserta ODP bila dipilih.
     */
    public function updateCustomerLocation(UpdateCustomerLocationRequest $request, Customer $customer): RedirectResponse
    {
        $attributes = [
            'latitude' => round((float) $request->validated('latitude'), 7),
            'longitude' => round((float) $request->validated('longitude'), 7),
        ];

        $odpId = $request->validated('odp_id');

        if ($odpId !== null && (int) $odpId !== $customer->odp_id) {
            // Nomor port milik ODP lama tidak berlaku di ODP baru.
            $attributes += ['odp_id' => (int) $odpId, 'odp_port' => null];
        }

        $customer->update($attributes);

        return back();
    }
}
