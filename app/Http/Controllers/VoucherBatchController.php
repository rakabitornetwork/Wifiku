<?php

namespace App\Http\Controllers;

use App\Actions\Voucher\CreateVoucherBatch;
use App\Enums\VoucherBatchStatus;
use App\Enums\VoucherStatus;
use App\Http\Requests\VoucherBatchRequest;
use App\Jobs\Voucher\DeleteVouchersJob;
use App\Models\HotspotProfile;
use App\Models\Reseller;
use App\Models\Router;
use App\Models\Voucher;
use App\Models\VoucherBatch;
use App\Services\Mikrotik\MikrotikCommandException;
use App\Services\Mikrotik\MikrotikConnectionException;
use App\Services\Mikrotik\MikrotikService;
use App\Services\Settings\SettingService;
use App\Services\Voucher\VoucherCodeGenerator;
use App\Support\Toast;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Inertia\Inertia;
use Inertia\Response;

class VoucherBatchController extends Controller
{
    public function index(Request $request): Response
    {
        $routerId = $request->integer('router_id') ?: null;

        return Inertia::render('Hotspot/Batches/Index', [
            'routers' => Router::orderBy('name')->get(['id', 'name']),
            'routerId' => $routerId ? (string) $routerId : '',
            'routerStats' => $routerId ? Voucher::query()->where('router_id', $routerId)->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status') : null,
            'batches' => VoucherBatch::query()
                ->when($routerId, fn ($query) => $query->where('router_id', $routerId))
                ->with(['router:id,name', 'hotspotProfile:id,name', 'reseller:id,name'])
                ->withCount(['vouchers', 'vouchers as used_count' => fn ($query) => $query->where('status', '!=', VoucherStatus::Unused)])
                ->orderByDesc('id')
                ->tap(fn ($query) => $this->applySort($query, $this->batchSortColumns()))
                ->paginate($this->perPage(15))
                ->withQueryString(),
        ]);
    }

    public function create(): Response
    {
        return Inertia::render('Hotspot/Batches/Create', [
            'profiles' => HotspotProfile::query()
                ->with('router:id,name')
                ->where('is_active', true)
                ->orderBy('router_id')
                ->orderBy('price')
                ->get(['id', 'router_id', 'name', 'price', 'validity_minutes']),
            'resellers' => Reseller::where('is_active', true)->orderBy('name')->get(['id', 'name']),
            'charsets' => array_keys(VoucherCodeGenerator::CHARSETS),
        ]);
    }

    public function store(VoucherBatchRequest $request, CreateVoucherBatch $createVoucherBatch): RedirectResponse
    {
        $batch = $createVoucherBatch->handle($request->validated(), $request->user());

        Toast::success("Batch {$batch->batch_code} dibuat; voucher sedang digenerate di antrean.");

        return to_route('hotspot.batches.show', $batch);
    }

    public function show(Request $request, VoucherBatch $batch): Response
    {
        $batch->load(['router:id,name', 'hotspotProfile:id,name,price,validity_minutes', 'reseller:id,name']);

        $status = VoucherStatus::tryFrom((string) $request->query('status'));

        return Inertia::render('Hotspot/Batches/Show', [
            'batch' => $batch,
            'stats' => $batch->vouchers()->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status'),
            'vouchers' => $batch->vouchers()
                ->when($status, fn ($query) => $query->where('status', $status))
                ->orderBy('id')
                ->tap(fn ($query) => $this->applySort($query, ['code' => 'code', 'price' => 'price', 'first_login' => 'first_login_at', 'expires' => 'expires_at', 'status' => 'status']))
                ->paginate($this->perPage(50), ['id', 'code', 'password', 'price', 'status', 'first_login_at', 'expires_at'])
                ->withQueryString(),
            'status' => $status?->value ?? '',
        ]);
    }

    /**
     * Isi Hotspot Server pada batch lama yang dibuat tanpa server ("all"), agar QR cetak memakai alamat login
     * hotspot yang benar. Hanya mengubah catatan batch: user voucher di router tidak disentuh, jadi tetap berlaku
     * di semua server. Batch yang sudah terikat server ditolak karena user-nya di router terikat ke server itu.
     */
    public function updateServer(Request $request, VoucherBatch $batch): RedirectResponse
    {
        $validated = $request->validate(['server' => ['required', 'string', 'max:100']]);

        if (filled($batch->server)) {
            Toast::error("Batch ini sudah terikat ke server {$batch->server}; user voucher di router terikat ke server itu.");

            return back();
        }

        try {
            $servers = MikrotikService::forRouter($batch->router)->hotspotServers();
        } catch (MikrotikConnectionException|MikrotikCommandException $exception) {
            Toast::error("Gagal membaca router: {$exception->getMessage()}");

            return back();
        }

        if (! in_array($validated['server'], $servers, true)) {
            Toast::error("Server {$validated['server']} tidak ada di router {$batch->router->name}.");

            return back();
        }

        $batch->update(['server' => $validated['server']]);

        activity('Voucher')->causedBy($request->user())->withProperties(['batch' => $batch->batch_code, 'server' => $validated['server']])->log("Atur server hotspot batch {$batch->batch_code}");

        Toast::success("Server batch {$batch->batch_code} diatur ke {$validated['server']}. Cetak ulang untuk QR yang benar.");

        return back();
    }

    /**
     * Hapus voucher satu batch dari router dan database. Voucher terpakai hanya ikut terhapus bila diminta.
     */
    public function destroyVouchers(Request $request, VoucherBatch $batch): RedirectResponse
    {
        $includeUsed = $request->boolean('include_used');

        if (in_array($batch->status, [VoucherBatchStatus::Queued, VoucherBatchStatus::Processing], true)) {
            Toast::error('Batch masih digenerate. Tunggu sampai selesai sebelum menghapus vouchernya.');

            return back();
        }

        DeleteVouchersJob::dispatch($batch->router_id, $batch->id, $includeUsed);

        activity('Voucher')->causedBy($request->user())->withProperties(['batch' => $batch->batch_code, 'include_used' => $includeUsed])->log("Hapus voucher batch {$batch->batch_code}");

        Toast::success('Voucher batch dihapus lewat antrean: dari router lalu dari database.');

        return to_route('hotspot.batches.index');
    }

    /**
     * Hapus voucher seluruh batch milik satu router dari router dan database.
     */
    public function destroyRouterVouchers(Request $request, Router $router): RedirectResponse
    {
        $includeUsed = $request->boolean('include_used');

        DeleteVouchersJob::dispatch($router->id, null, $includeUsed);

        activity('Voucher')->causedBy($request->user())->withProperties(['router' => $router->name, 'include_used' => $includeUsed])->log("Hapus voucher router {$router->name}");

        Toast::success("Voucher router {$router->name} dihapus lewat antrean: dari router lalu dari database.");

        return back();
    }

    /**
     * Halaman cetak mandiri (tanpa sidebar), hanya voucher berstatus Belum dipakai: A4 grid atau thermal 58/80 mm dengan QR auto-login.
     */
    public function print(VoucherBatch $batch, SettingService $settings): Response
    {
        $batch->load(['router', 'hotspotProfile:id,name,price,validity_minutes', 'reseller:id,name,phone']);

        return Inertia::render('Print/Vouchers', [
            'batch' => $batch->only(['id', 'batch_code', 'status']) + [
                'profile' => $batch->hotspotProfile->only(['name', 'price', 'validity_minutes']),
            ],
            'company' => $settings->get('company', 'name', config('app.name')),
            'contact' => $batch->reseller !== null
                ? ['label' => 'Agen', 'name' => $batch->reseller->name, 'phone' => $batch->reseller->phone]
                : ['label' => 'CS', 'name' => null, 'phone' => $settings->get('company', 'cs_whatsapp')],
            'loginUrl' => $this->loginUrlFor($batch) ?? $batch->router->hotspot_login_url ?: ($settings->get('hotspot', 'login_url') ?: null),
            'vouchers' => $batch->vouchers()->where('status', VoucherStatus::Unused)->orderBy('id')->get(['id', 'code', 'password']),
        ]);
    }

    /**
     * Alamat login hotspot sesuai Hotspot Server batch, dibaca dari router. Satu router bisa punya beberapa hotspot
     * (VLAN) dengan IP berbeda. Null bila batch tanpa server atau router tidak terjangkau.
     */
    private function loginUrlFor(VoucherBatch $batch): ?string
    {
        if (blank($batch->server)) {
            return null;
        }

        try {
            $url = MikrotikService::forRouter($batch->router)->hotspotLoginUrl($batch->server);
        } catch (MikrotikConnectionException|MikrotikCommandException $exception) {
            Log::warning("Alamat login hotspot batch {$batch->batch_code} gagal dibaca dari router {$batch->router->name}: {$exception->getMessage()}");

            return null;
        }

        if ($url === null) {
            Log::warning("Server hotspot {$batch->server} (batch {$batch->batch_code}) tidak ditemukan atau tidak punya alamat di router {$batch->router->name}.");
        }

        return $url;
    }

    /**
     * @return array<string, string|Closure>
     */
    private function batchSortColumns(): array
    {
        return [
            'batch_code' => 'batch_code',
            'profile' => fn () => HotspotProfile::query()->select('name')->whereColumn('hotspot_profiles.id', 'voucher_batches.hotspot_profile_id'),
            'router' => fn () => Router::query()->select('name')->whereColumn('routers.id', 'voucher_batches.router_id'),
            'server' => 'server',
            'reseller' => fn () => Reseller::query()->select('name')->whereColumn('resellers.id', 'voucher_batches.reseller_id'),
            'vouchers' => 'vouchers_count',
            'used' => 'used_count',
            'created' => 'created_at',
            'status' => 'status',
        ];
    }
}
