<?php

namespace App\Http\Controllers;

use App\Actions\Asset\MatchAssetsToCustomers;
use App\Enums\AssetStatus;
use App\Enums\AssetType;
use App\Http\Requests\AssetRequest;
use App\Models\Asset;
use App\Models\Customer;
use App\Support\Toast;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class AssetController extends Controller
{
    private const BULK_LIMIT = 1000;

    /** Batas mundur tanggal pasang acak: 2 tahun. */
    private const MAX_RANDOM_INSTALL_DAYS = 730;

    public function index(Request $request): Response
    {
        $search = trim((string) $request->query('search'));
        $status = AssetStatus::tryFrom((string) $request->query('status'));
        $type = AssetType::tryFrom((string) $request->query('type'));

        $assets = $this->filteredQuery($request)
            ->with('customer:id,customer_code,name')
            ->orderByDesc('id')
            ->tap(fn ($query) => $this->applySort($query, $this->sortColumns()))
            ->paginate($this->perPage(15))
            ->withQueryString();

        return Inertia::render('Assets/Index', [
            'assets' => $assets,
            'filters' => ['search' => $search, 'status' => $status?->value ?? '', 'type' => $type?->value ?? ''],
        ]);
    }

    /**
     * Ubah status banyak perangkat sekaligus. Hanya perangkat yang sudah punya ID PPPoE yang diproses; ID terpilih
     * atau seluruh hasil filter saat select_all. Tanggal pasang bisa diacak maksimal 2 tahun ke belakang.
     */
    public function updateStatusMany(Request $request): RedirectResponse
    {
        $validated = $request->validate([
            'ids' => ['required_without:select_all', 'array', 'max:'.self::BULK_LIMIT],
            'ids.*' => ['integer'],
            'select_all' => ['sometimes', 'boolean'],
            'status' => ['required', Rule::enum(AssetStatus::class)],
            'randomize_installed_at' => ['sometimes', 'boolean'],
        ]);

        $status = AssetStatus::from($validated['status']);
        $randomize = (bool) ($validated['randomize_installed_at'] ?? false);

        $query = ($validated['select_all'] ?? false)
            ? $this->filteredQuery($request, (string) $request->input('filter_status'))
            : Asset::query()->whereIn('id', $validated['ids']);

        $assets = $query->whereNotNull('pppoe_username')->where('pppoe_username', '!=', '')->limit(self::BULK_LIMIT + 1)->get();

        if ($assets->count() > self::BULK_LIMIT) {
            return back()->withErrors(['ids' => 'Maksimal '.self::BULK_LIMIT.' perangkat per proses. Persempit filter lalu ulangi.']);
        }

        $updated = 0;
        $skipped = 0;

        foreach ($assets as $asset) {
            // Status Terpasang wajib punya pelanggan; Di gudang tidak boleh punya pelanggan (sama dengan form ubah).
            if ($status === AssetStatus::Installed && $asset->customer_id === null) {
                $skipped++;

                continue;
            }

            $changes = ['status' => $status];

            if ($status === AssetStatus::InStock) {
                $changes['customer_id'] = null;
            }

            if ($randomize) {
                $changes['installed_at'] = now()->subDays(random_int(0, self::MAX_RANDOM_INSTALL_DAYS))->toDateString();
            }

            $asset->update($changes);
            $updated++;
        }

        activity('Aset')->causedBy($request->user())->withProperties(['count' => $updated, 'status' => $status->value, 'randomize_installed_at' => $randomize])->log("Ubah status massal {$updated} perangkat");

        Toast::success("{$updated} perangkat diubah.".($skipped > 0 ? " {$skipped} dilewati karena belum punya pelanggan (status Terpasang wajib punya pelanggan)." : ''));

        return back();
    }

    /**
     * Pasangkan perangkat tanpa pelanggan ke pelanggan dengan username PPPoE yang sama; duplikat dilewati.
     */
    public function matchCustomers(Request $request, MatchAssetsToCustomers $matchAssets): RedirectResponse
    {
        $result = $matchAssets->handle();

        activity('Aset')->causedBy($request->user())->withProperties($result)->log("Pasangkan {$result['matched']} perangkat ke pelanggan berdasarkan ID PPPoE");

        Toast::success("{$result['matched']} perangkat dipasangkan ke pelanggan. {$result['duplicate']} dilewati karena username PPPoE dipakai lebih dari satu pelanggan, {$result['not_found']} tidak ada pelanggan yang cocok.");

        return back();
    }

    public function store(AssetRequest $request): RedirectResponse
    {
        Asset::create($request->validated());

        Toast::success('Perangkat berhasil ditambahkan.');

        return back();
    }

    public function update(AssetRequest $request, Asset $asset): RedirectResponse
    {
        $asset->update($request->validated());

        Toast::success('Perangkat berhasil diperbarui.');

        return back();
    }

    public function destroy(Asset $asset): RedirectResponse
    {
        $asset->delete();

        Toast::success('Perangkat dihapus.');

        return back();
    }

    /**
     * @return Builder<Asset>
     */
    private function filteredQuery(Request $request, ?string $statusFilter = null): Builder
    {
        $search = trim((string) $request->input('search'));
        $status = AssetStatus::tryFrom($statusFilter ?? (string) $request->input('status'));
        $type = AssetType::tryFrom((string) $request->input('type'));

        return Asset::query()
            ->when($search !== '', fn ($query) => $query->where(function ($query) use ($search) {
                $query->where('serial_number', 'like', "%{$search}%")
                    ->orWhere('mac_address', 'like', "%{$search}%")
                    ->orWhere('pppoe_username', 'like', "%{$search}%")
                    ->orWhere('brand', 'like', "%{$search}%")
                    ->orWhere('model', 'like', "%{$search}%")
                    ->orWhereHas('customer', fn ($query) => $query->where('name', 'like', "%{$search}%"));
            }))
            ->when($status, fn ($query) => $query->where('status', $status))
            ->when($type, fn ($query) => $query->where('type', $type));
    }

    /**
     * @return array<string, string|Closure>
     */
    private function sortColumns(): array
    {
        return [
            'serial_number' => 'serial_number',
            'type' => 'type',
            'mac_address' => 'mac_address',
            'pppoe_username' => 'pppoe_username',
            'ownership' => 'ownership',
            'customer' => fn () => Customer::query()->select('name')->whereColumn('customers.id', 'assets.customer_id'),
            'rx_power' => 'last_rx_power',
            'status' => 'status',
        ];
    }
}
