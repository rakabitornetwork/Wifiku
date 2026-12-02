<?php

namespace App\Console\Commands;

use App\Enums\AssetStatus;
use App\Enums\AssetType;
use App\Models\Asset;
use App\Models\Customer;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Perintah sekali jalan: ONT berstatus Stok yang punya ID PPPoE dipasangkan ke pelanggan dengan ID PPPoE sama
 * lalu diubah ke Terpasang. Bila satu ID PPPoE dipakai beberapa ONT, hanya yang paling baru terlihat yang dipasang.
 * Tanpa --apply hanya simulasi.
 */
#[Signature('assets:pair-pppoe {--installed-at=2022-01-01 : Tanggal pasang (Y-m-d)} {--map=* : Koreksi ID PPPoE ONT, format idonu=idpelanggan} {--apply : Simpan perubahan (tanpa ini hanya simulasi)}')]
#[Description('Pasang ONT Stok ke pelanggan berdasarkan ID PPPoE (sekali jalan, simulasi kecuali --apply)')]
class PairAssetsByPppoe extends Command
{
    public function handle(): int
    {
        $installedAt = (string) $this->option('installed-at');

        if (! preg_match('/^\d{4}-\d{2}-\d{2}$/', $installedAt) || strtotime($installedAt) === false) {
            $this->components->error('Format --installed-at harus Y-m-d.');

            return self::FAILURE;
        }

        $corrections = [];

        foreach ((array) $this->option('map') as $pair) {
            [$from, $to] = array_pad(explode('=', (string) $pair, 2), 2, '');

            if ($from === '' || $to === '') {
                $this->components->error("Format --map salah: {$pair} (harus idonu=idpelanggan).");

                return self::FAILURE;
            }

            $corrections[$from] = $to;
        }

        $groups = Asset::query()
            ->where('type', AssetType::Ont)
            ->where('status', AssetStatus::InStock)
            ->whereNotNull('pppoe_username')
            ->get()
            ->groupBy(fn (Asset $asset) => $corrections[$asset->pppoe_username] ?? $asset->pppoe_username);

        $rows = [];
        $plan = [];

        foreach ($groups as $username => $assets) {
            $winner = $assets->sortByDesc(fn (Asset $asset) => [$asset->last_seen_at?->getTimestamp() ?? 0, $asset->id])->first();
            $customers = Customer::query()->where('pppoe_username', $username)->get();

            foreach ($assets->where('id', '!=', $winner->id) as $loser) {
                $rows[] = [$loser->id, $loser->serial_number, $username, '-', 'Dilewati: ada ONT lebih baru untuk ID PPPoE ini'];
            }

            if ($customers->count() !== 1) {
                $rows[] = [$winner->id, $winner->serial_number, $username, '-', $customers->isEmpty() ? 'Dilewati: tidak ada pelanggan dengan ID PPPoE ini' : 'Dilewati: ID PPPoE cocok ke lebih dari satu pelanggan'];

                continue;
            }

            $customer = $customers->first();

            if (Asset::query()->where('customer_id', $customer->id)->where('status', AssetStatus::Installed)->exists()) {
                $rows[] = [$winner->id, $winner->serial_number, $username, $customer->customer_code, 'Dilewati: pelanggan sudah punya ONT terpasang'];

                continue;
            }

            $plan[] = [$winner, $customer, $username];
            $rows[] = [$winner->id, $winner->serial_number, $username, $customer->customer_code, 'DIPASANG'];
        }

        $this->table(['ID', 'Serial', 'ID PPPoE', 'Pelanggan', 'Hasil'], $rows);

        if (! $this->option('apply')) {
            $this->components->info(count($plan).' ONT akan dipasang. Simulasi saja; jalankan ulang dengan --apply untuk menyimpan.');

            return self::SUCCESS;
        }

        DB::transaction(function () use ($plan, $installedAt): void {
            foreach ($plan as [$asset, $customer, $username]) {
                $asset->update([
                    'status' => AssetStatus::Installed,
                    'customer_id' => $customer->id,
                    'pppoe_username' => $username,
                    'installed_at' => $installedAt,
                ]);
            }
        });

        $this->components->info(count($plan).' ONT dipasang dengan tanggal pasang '.$installedAt.'.');

        return self::SUCCESS;
    }
}
