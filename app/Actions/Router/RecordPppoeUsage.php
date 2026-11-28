<?php

namespace App\Actions\Router;

use App\Enums\CustomerStatus;
use App\Models\Customer;
use App\Models\CustomerDailyUsage;
use App\Models\CustomerUsage;
use App\Models\Router;
use App\Services\Mikrotik\MikrotikService;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;

/**
 * Menambahkan pemakaian bandwidth tiap pelanggan dari counter interface PPPoE router ke baris bulan berjalan.
 *
 * Counter router mulai dari nol tiap sesi baru, jadi yang dijumlahkan adalah selisih dari pembacaan sebelumnya:
 *  - pembacaan pertama sebuah pelanggan hanya menyimpan patokan (riwayat sebelum aplikasi memantau tidak diketahui);
 *  - setelah sesi berakhir (interface hilang) patokan dikosongkan, sehingga counter sesi baru dihitung penuh;
 *  - counter yang lebih kecil dari patokan dianggap sesi baru yang sempat putus-sambung di antara dua pembacaan.
 * Trafik antara pembacaan terakhir dan putusnya sesi tidak terbaca (paling banyak satu menit per pemutusan).
 */
class RecordPppoeUsage
{
    public function handle(Router $router): void
    {
        $counters = MikrotikService::forRouter($router)->pppoeInterfaceCounters();
        $month = CustomerUsage::currentMonth();
        $today = CustomerDailyUsage::today();

        Customer::query()
            ->where('router_id', $router->id)
            ->whereIn('status', [CustomerStatus::Active, CustomerStatus::Isolated])
            ->whereNotNull('pppoe_username')
            ->select(['id', 'pppoe_username'])
            ->chunkById(200, function (Collection $customers) use ($counters, $month, $today): void {
                $ids = $customers->pluck('id');
                $current = CustomerUsage::query()->whereIn('customer_id', $ids)->where('month', $month)->get()->keyBy('customer_id');
                $previous = CustomerUsage::query()->whereIn('customer_id', $ids)->where('month', '<', $month)->orderByDesc('month')->get()->unique('customer_id')->keyBy('customer_id');

                $daily = CustomerDailyUsage::query()->whereIn('customer_id', $ids)->where('date', $today)->get()->keyBy('customer_id');

                DB::transaction(function () use ($customers, $counters, $month, $today, $current, $previous, $daily): void {
                    foreach ($customers as $customer) {
                        $this->record($customer, $counters[$customer->pppoe_username] ?? null, $month, $current->get($customer->id), $previous->get($customer->id), $daily->get($customer->id), $today);
                    }
                });
            });
    }

    /**
     * @param  array{rx: int, tx: int}|null  $counter
     */
    private function record(Customer $customer, ?array $counter, string $month, ?CustomerUsage $usage, ?CustomerUsage $previous, ?CustomerDailyUsage $daily, string $today): void
    {
        if ($usage === null) {
            if ($counter === null && $previous === null) {
                return;
            }

            // Bulan baru: patokan diteruskan dari bulan lalu agar trafik sesi yang berlanjut tidak dihitung dua kali.
            $usage = new CustomerUsage([
                'customer_id' => $customer->id,
                'month' => $month,
                'last_rx_byte' => $previous?->last_rx_byte,
                'last_tx_byte' => $previous?->last_tx_byte,
            ]);
        }

        if ($counter === null) {
            // Sesi berakhir: counter sesi berikutnya mulai dari nol, jadi patokan lama tidak berlaku lagi.
            if ($usage->last_rx_byte !== null || $usage->last_tx_byte !== null || ! $usage->exists) {
                $usage->fill(['last_rx_byte' => null, 'last_tx_byte' => null])->save();
            }

            return;
        }

        $firstSighting = ! $usage->exists && $previous === null;

        $upload = $firstSighting ? 0 : $this->delta($counter['rx'], $usage->last_rx_byte);
        $download = $firstSighting ? 0 : $this->delta($counter['tx'], $usage->last_tx_byte);

        $usage->fill([
            'upload_bytes' => (int) $usage->upload_bytes + $upload,
            'download_bytes' => (int) $usage->download_bytes + $download,
            'last_rx_byte' => $counter['rx'],
            'last_tx_byte' => $counter['tx'],
        ]);

        if ($usage->isDirty() || ! $usage->exists) {
            $usage->save();
        }

        if ($upload + $download > 0) {
            $daily ??= new CustomerDailyUsage(['customer_id' => $customer->id, 'date' => $today]);
            $daily->fill([
                'upload_bytes' => (int) $daily->upload_bytes + $upload,
                'download_bytes' => (int) $daily->download_bytes + $download,
            ])->save();
        }
    }

    private function delta(int $counter, ?int $last): int
    {
        if ($last === null || $counter < $last) {
            return $counter;
        }

        return $counter - $last;
    }
}
