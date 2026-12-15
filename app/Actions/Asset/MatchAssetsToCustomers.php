<?php

namespace App\Actions\Asset;

use App\Enums\AssetStatus;
use App\Models\Asset;
use App\Models\Customer;
use Illuminate\Support\Collection;

/**
 * Pasangkan perangkat yang belum punya pelanggan ke pelanggan yang username PPPoE-nya sama dengan ID PPPoE
 * perangkat (tanpa membedakan huruf besar/kecil). Bila lebih dari satu pelanggan memakai username itu
 * (misalnya di router berbeda), perangkat dilewati karena tidak bisa dipastikan pemiliknya.
 */
class MatchAssetsToCustomers
{
    /**
     * @return array{matched: int, duplicate: int, not_found: int}
     */
    public function handle(): array
    {
        $result = ['matched' => 0, 'duplicate' => 0, 'not_found' => 0];

        /** @var Collection<string, Collection<int, int>> $customerIdsByUsername */
        $customerIdsByUsername = Customer::query()
            ->toBase()
            ->get(['id', 'pppoe_username'])
            ->groupBy(fn (object $customer): string => mb_strtolower(trim($customer->pppoe_username)))
            ->map(fn (Collection $customers): Collection => $customers->pluck('id'));

        Asset::query()
            ->whereNull('customer_id')
            ->whereNotNull('pppoe_username')
            ->where('pppoe_username', '!=', '')
            ->each(function (Asset $asset) use ($customerIdsByUsername, &$result): void {
                $customerIds = $customerIdsByUsername->get(mb_strtolower(trim($asset->pppoe_username)));

                if ($customerIds === null) {
                    $result['not_found']++;

                    return;
                }

                if ($customerIds->count() > 1) {
                    $result['duplicate']++;

                    return;
                }

                // Perangkat yang terpasang di pelanggan berstatus Terpasang; perangkat rusak/dikembalikan tetap.
                $asset->update([
                    'customer_id' => $customerIds->first(),
                    'status' => $asset->status === AssetStatus::InStock ? AssetStatus::Installed : $asset->status,
                ]);
                $result['matched']++;
            });

        return $result;
    }
}
