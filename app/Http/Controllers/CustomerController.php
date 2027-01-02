<?php

namespace App\Http\Controllers;

use App\Actions\Customer\AssignCustomerMitra;
use App\Actions\Customer\CreateCustomer;
use App\Actions\Customer\DeleteCustomer;
use App\Actions\Customer\SetIsolationBypass;
use App\Actions\Customer\UpdateCustomer;
use App\Enums\CustomerStatus;
use App\Http\Requests\CustomerRequest;
use App\Models\Customer;
use App\Models\CustomerUsage;
use App\Models\Odp;
use App\Models\Package;
use App\Models\Router;
use App\Models\User;
use App\Support\Permissions;
use App\Support\Toast;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class CustomerController extends Controller
{
    private const BULK_LIMIT = 1000;

    /** Kolom yang boleh diurutkan dari judul tabel. */
    private const SORTABLE = ['customer_code', 'name', 'whatsapp', 'pppoe_username', 'package', 'router', 'billing_day', 'status', 'usage'];

    public function index(Request $request): Response
    {
        $sort = in_array($request->query('sort'), self::SORTABLE, true) ? (string) $request->query('sort') : '';
        $direction = $request->query('direction') === 'desc' ? 'desc' : 'asc';

        $customers = $this->filteredQuery($request)
            ->with(['router:id,name', 'package:id,name', 'odp:id,name', 'mitra:id,name'])
            ->tap(fn (Builder $query) => $this->applySorting($query, $sort, $direction))
            ->paginate($this->perPage(15))
            ->withQueryString();

        $usages = CustomerUsage::query()
            ->whereIn('customer_id', $customers->pluck('id'))
            ->where('month', CustomerUsage::currentMonth())
            ->get()
            ->keyBy('customer_id');

        $customers->through(fn (Customer $customer): array => [
            ...$customer->toArray(),
            'usage' => ['download' => (int) ($usages->get($customer->id)?->download_bytes ?? 0), 'upload' => (int) ($usages->get($customer->id)?->upload_bytes ?? 0)],
        ]);

        $status = CustomerStatus::tryFrom((string) $request->query('status'));
        $routerId = $request->integer('router_id') ?: null;

        return Inertia::render('Customers/Index', [
            'customers' => $customers,
            'routers' => Router::orderBy('name')->get(['id', 'name']),
            'mitras' => $this->mitraOptions(),
            'can_assign_mitra' => (bool) $request->user()->hasRole('Owner'),
            'filters' => ['pemilik' => $this->ownerFilter($request), 'search' => trim((string) $request->query('search')), 'status' => $status?->value ?? '', 'router_id' => $routerId ? (string) $routerId : '', 'kontak' => $request->query('kontak') === 'tanpa-wa' ? 'tanpa-wa' : '', 'bypass' => $request->boolean('bypass') ? '1' : '', 'sort' => $sort, 'direction' => $direction],
        ]);
    }

    public function create(Request $request): Response
    {
        return Inertia::render('Customers/Form', ['customer' => null, ...$this->formOptions($request)]);
    }

    public function store(CustomerRequest $request, CreateCustomer $createCustomer, AssignCustomerMitra $assignMitra): RedirectResponse
    {
        $customer = $createCustomer->handle($request->payload());

        if ($request->hasMitraChoice()) {
            $assignMitra->handle($customer, $request->mitraChoice());
        }

        Toast::success("Pelanggan {$customer->customer_code} berhasil ditambahkan.");

        return to_route('customers.index');
    }

    public function edit(Request $request, Customer $customer): Response
    {
        return Inertia::render('Customers/Form', [
            'customer' => $customer->only([
                'id', 'customer_code', 'router_id', 'mitra_id', 'package_id', 'odp_id', 'odp_port', 'nik', 'name', 'whatsapp', 'address', 'village',
                'latitude', 'longitude', 'pppoe_username', 'billing_cycle', 'billing_day', 'due_days', 'status', 'is_isolation_bypassed',
            ]) + [
                'installed_at' => $customer->installed_at->toDateString(),
                'installed_on' => $customer->installed_on?->toDateString() ?? '',
                'promise_to_pay_until' => $customer->promise_to_pay_until?->toDateString(),
            ],
            ...$this->formOptions($request, $customer->package_id),
        ]);
    }

    public function update(CustomerRequest $request, Customer $customer, UpdateCustomer $updateCustomer, AssignCustomerMitra $assignMitra): RedirectResponse
    {
        $updateCustomer->handle($customer, $request->payload());

        if ($request->hasMitraChoice()) {
            $assignMitra->handle($customer, $request->mitraChoice());
        }

        Toast::success('Data pelanggan berhasil diperbarui.');

        return to_route('customers.index');
    }

    public function destroy(Customer $customer, DeleteCustomer $deleteCustomer): RedirectResponse
    {
        $deleteCustomer->handle($customer);

        Toast::success('Pelanggan dihapus. Secret PPPoE di router akan dihapus lewat antrean.');

        return back();
    }

    /**
     * Urutkan berdasarkan kolom pilihan (whitelist); tanpa pilihan, yang terbaru di atas.
     *
     * @param  Builder<Customer>  $query
     */
    private function applySorting(Builder $query, string $sort, string $direction): void
    {
        match ($sort) {
            'package' => $query->orderBy(Package::select('name')->whereColumn('packages.id', 'customers.package_id'), $direction),
            'router' => $query->orderBy(Router::select('name')->whereColumn('routers.id', 'customers.router_id'), $direction),
            'usage' => $query->orderByRaw('coalesce((select download_bytes + upload_bytes from customer_usages where customer_usages.customer_id = customers.id and customer_usages.month = ?), 0) '.$direction, [CustomerUsage::currentMonth()]),
            '' => null,
            default => $query->orderBy($sort, $direction),
        };

        $query->orderByDesc('id');
    }

    /**
     * Hapus banyak pelanggan sekaligus: berdasarkan ID terpilih, atau seluruh hasil filter saat select_all.
     */
    public function destroyMany(Request $request, DeleteCustomer $deleteCustomer): RedirectResponse
    {
        $validated = $request->validate([
            'ids' => ['required_without:select_all', 'array', 'max:'.self::BULK_LIMIT],
            'ids.*' => ['integer'],
            'select_all' => ['sometimes', 'boolean'],
        ]);

        $query = ($validated['select_all'] ?? false)
            ? $this->filteredQuery($request)
            : Customer::query()->whereIn('id', $validated['ids']);

        $customers = $query->limit(self::BULK_LIMIT + 1)->get();

        if ($customers->count() > self::BULK_LIMIT) {
            return back()->withErrors(['ids' => 'Maksimal '.self::BULK_LIMIT.' pelanggan per penghapusan. Persempit filter lalu ulangi.']);
        }

        foreach ($customers as $customer) {
            $deleteCustomer->handle($customer);
        }

        activity('Pelanggan')->causedBy($request->user())->withProperties(['count' => $customers->count()])->log("Hapus massal {$customers->count()} pelanggan");

        Toast::success("{$customers->count()} pelanggan dihapus. Secret PPPoE di router akan dihapus lewat antrean.");

        return back();
    }

    /**
     * Pindahkan pemilik banyak pelanggan sekaligus (hanya Owner): ke mitra terpilih, atau kembali ke Owner bila mitra_id kosong.
     */
    public function moveOwner(Request $request, AssignCustomerMitra $assignMitra): RedirectResponse
    {
        abort_unless($request->user()->hasRole('Owner'), 403);

        $validated = $request->validate([
            'ids' => ['required_without:select_all', 'array', 'max:'.self::BULK_LIMIT],
            'ids.*' => ['integer'],
            'select_all' => ['sometimes', 'boolean'],
            'mitra_id' => ['nullable', 'integer', 'exists:users,id'],
        ]);

        $mitra = filled($validated['mitra_id'] ?? null) ? User::find($validated['mitra_id']) : null;

        if ($mitra !== null && ! $mitra->isMitra()) {
            return back()->withErrors(['mitra_id' => 'Pemilik harus berupa pengguna dengan role Mitra.']);
        }

        if ($mitra !== null && ! $mitra->is_active) {
            return back()->withErrors(['mitra_id' => AssignCustomerMitra::INACTIVE_MITRA_MESSAGE]);
        }

        $query = ($validated['select_all'] ?? false)
            ? $this->filteredQuery($request)
            : Customer::query()->whereIn('id', $validated['ids']);

        $customers = $query->limit(self::BULK_LIMIT + 1)->get();

        if ($customers->count() > self::BULK_LIMIT) {
            return back()->withErrors(['ids' => 'Maksimal '.self::BULK_LIMIT.' pelanggan per pemindahan. Persempit filter lalu ulangi.']);
        }

        foreach ($customers as $customer) {
            $assignMitra->handle($customer, $mitra);
        }

        $target = $mitra ? "mitra {$mitra->name}" : 'Owner';

        activity('Pelanggan')->causedBy($request->user())->withProperties(['count' => $customers->count(), 'mitra_id' => $mitra?->id])->log("Pindah pemilik {$customers->count()} pelanggan ke {$target}");

        Toast::success("{$customers->count()} pelanggan dipindahkan ke {$target}.");

        return back();
    }

    /**
     * Aktifkan atau matikan bypass isolir otomatis untuk banyak pelanggan sekaligus.
     */
    public function setIsolationBypass(Request $request, SetIsolationBypass $setBypass): RedirectResponse
    {
        $validated = $request->validate([
            'ids' => ['required_without:select_all', 'array', 'max:'.self::BULK_LIMIT],
            'ids.*' => ['integer'],
            'select_all' => ['sometimes', 'boolean'],
            'enabled' => ['required', 'boolean'],
        ]);

        $enabled = $request->boolean('enabled');

        $query = ($validated['select_all'] ?? false)
            ? $this->filteredQuery($request)
            : Customer::query()->whereIn('id', $validated['ids'] ?? []);

        $customers = $query->limit(self::BULK_LIMIT + 1)->get();

        if ($customers->count() > self::BULK_LIMIT) {
            return back()->withErrors(['ids' => 'Maksimal '.self::BULK_LIMIT.' pelanggan per perubahan bypass. Persempit filter lalu ulangi.']);
        }

        $changed = $customers->filter(fn (Customer $customer): bool => $setBypass->handle($customer, $enabled))->count();
        $action = $enabled ? 'diaktifkan' : 'dimatikan';

        if ($changed > 0) {
            activity('Pelanggan')->causedBy($request->user())->withProperties(['count' => $changed])->log("Bypass isolir {$action} untuk {$changed} pelanggan");
        }

        Toast::success("Bypass isolir {$action} untuk {$changed} pelanggan.");

        return back();
    }

    /**
     * Nilai filter pemilik yang valid: '' (semua), 'saya' (milik Owner), atau id mitra.
     */
    private function ownerFilter(Request $request): string
    {
        $value = (string) $request->input('pemilik');

        return $value === 'saya' || ctype_digit($value) ? $value : '';
    }

    /**
     * Semua mitra (termasuk nonaktif agar pemilik pelanggan lama tetap tampil); mitra nonaktif ditandai pada namanya.
     *
     * @return list<array{id: int, name: string}>
     */
    private function mitraOptions(): array
    {
        return User::role(Permissions::MITRA_ROLE)->orderBy('name')->get(['id', 'name', 'is_active'])->map(fn (User $user): array => ['id' => $user->id, 'name' => $user->is_active ? $user->name : "{$user->name} (nonaktif)"])->all();
    }

    /**
     * Pelanggan sesuai filter pencarian, status, router, pemilik, dan bypass isolir pada daftar.
     *
     * @return Builder<Customer>
     */
    private function filteredQuery(Request $request): Builder
    {
        $search = trim((string) $request->input('search'));
        $status = CustomerStatus::tryFrom((string) $request->input('status'));
        $routerId = $request->integer('router_id') ?: null;
        $withoutWhatsapp = $request->input('kontak') === 'tanpa-wa';
        $owner = $this->ownerFilter($request);

        return Customer::query()
            ->when($request->boolean('bypass'), fn ($query) => $query->where('is_isolation_bypassed', true))
            ->when($withoutWhatsapp, fn ($query) => $query->where(fn ($query) => $query->whereNull('whatsapp')->orWhere('whatsapp', '')))
            ->when($search !== '', fn ($query) => $query->where(function ($query) use ($search) {
                $query->where('name', 'like', "%{$search}%")
                    ->orWhere('customer_code', 'like', "%{$search}%")
                    ->orWhere('pppoe_username', 'like', "%{$search}%")
                    ->orWhere('whatsapp', 'like', "%{$search}%");
            }))
            ->when($status, fn ($query) => $query->where('status', $status))
            ->when($routerId, fn ($query) => $query->where('router_id', $routerId))
            ->when($owner === 'saya', fn ($query) => $query->whereNull('mitra_id'))
            ->when(ctype_digit($owner) && $owner !== '', fn ($query) => $query->where('mitra_id', (int) $owner));
    }

    /**
     * Pencarian ringan untuk CustomerPicker (mis. memasangkan ONT ke pelanggan); `status` opsional membatasi hasil.
     */
    public function search(Request $request): JsonResponse
    {
        $term = trim((string) $request->query('q'));

        if (mb_strlen($term) < 2) {
            return response()->json([]);
        }

        $status = CustomerStatus::tryFrom((string) $request->query('status'));

        return response()->json(
            Customer::query()
                ->where(fn ($query) => $query->where('name', 'like', "%{$term}%")->orWhere('customer_code', 'like', "%{$term}%"))
                ->when($status, fn ($query) => $query->where('status', $status))
                ->orderBy('name')
                ->limit(20)
                ->get(['id', 'customer_code', 'name', 'router_id', 'odp_id'])
        );
    }

    /**
     * @return array<string, mixed>
     */
    private function formOptions(Request $request, ?int $currentPackageId = null): array
    {
        return [
            'routers' => Router::orderBy('name')->get(['id', 'name']),
            'packages' => Package::where('is_active', true)->orWhere('id', $currentPackageId)->orderBy('price')->get(['id', 'router_id', 'name', 'price']),
            'odps' => Odp::orderBy('name')->get(['id', 'router_id', 'name', 'code', 'total_ports']),
            'mitras' => $this->mitraOptions(),
            'can_assign_mitra' => (bool) $request->user()->hasRole('Owner'),
        ];
    }
}
