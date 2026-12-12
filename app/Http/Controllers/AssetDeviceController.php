<?php

namespace App\Http\Controllers;

use App\Actions\Asset\ImportRacsDevices;
use App\Enums\AssetStatus;
use App\Enums\AssetType;
use App\Enums\WifiUpdateResult;
use App\Models\Asset;
use App\Services\Racs\RacsException;
use App\Services\Racs\RacsService;
use App\Support\Toast;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

/**
 * Aksi TR-069 langsung pada satu ONT (satu perangkat, sehingga dijalankan sinkron dengan timeout singkat).
 */
class AssetDeviceController extends Controller
{
    /**
     * Impor ONT dari RACS ke inventaris (sinkron: satu permintaan berhalaman dengan timeout singkat).
     */
    public function import(ImportRacsDevices $importDevices, RacsService $racs): RedirectResponse
    {
        if (! $racs->isConfigured()) {
            Toast::error('RACS belum dikonfigurasi di Pengaturan.');

            return back();
        }

        try {
            $result = $importDevices->handle();
        } catch (RacsException $exception) {
            Toast::error($exception->getMessage());

            return back();
        }

        Toast::success("Impor selesai: {$result['created']} ONT baru (status Stok), {$result['updated']} diperbarui. Ubah status ke Terpasang dan pasangkan ke pelanggan di Inventaris agar tampil di monitoring.");

        return back();
    }

    public function rxPower(Asset $asset, RacsService $racs): RedirectResponse
    {
        $this->ensureOnt($asset);

        try {
            $status = $racs->readStatus($asset);
        } catch (RacsException $exception) {
            Toast::error($exception->getMessage());

            return back();
        }

        $asset->forceFill(['last_rx_power' => $status['rx_power'], 'last_seen_at' => $status['last_inform'] ?? $asset->last_seen_at])->save();

        Toast::success($status['rx_power'] === null
            ? 'Perangkat terhubung, tetapi parameter RX Power tidak dilaporkan. Periksa jalur parameter di Pengaturan.'
            : "RX Power {$asset->serial_number}: {$status['rx_power']} dBm.");

        return back();
    }

    /**
     * SSID, password Wi-Fi, dan perangkat terhubung milik ONT (dibaca langsung dari RACS).
     */
    public function wifiDetails(Asset $asset, RacsService $racs): JsonResponse
    {
        $this->ensureOnt($asset);

        try {
            $details = $racs->readWifiDetails($asset);
        } catch (RacsException $exception) {
            return response()->json(['error' => $exception->getMessage()], 422);
        }

        return response()->json($details)->header('Cache-Control', 'no-store');
    }

    public function wifi(Request $request, Asset $asset, RacsService $racs): RedirectResponse
    {
        $this->ensureOnt($asset);

        $validated = $request->validate([
            'ssid' => ['nullable', 'required_without:password', 'string', 'max:32'],
            'password' => ['nullable', 'required_without:ssid', 'string', 'min:8', 'max:63'],
        ], [
            'ssid.required_without' => 'Isi SSID, password, atau keduanya.',
            'password.required_without' => 'Isi SSID, password, atau keduanya.',
        ]);

        $changed = match (true) {
            filled($validated['ssid'] ?? null) && filled($validated['password'] ?? null) => 'SSID dan password Wi-Fi',
            filled($validated['ssid'] ?? null) => 'SSID Wi-Fi',
            default => 'Password Wi-Fi',
        };

        try {
            $result = $racs->updateWifi($asset, $validated['ssid'] ?? null, $validated['password'] ?? null);
        } catch (RacsException $exception) {
            Toast::error($exception->getMessage());

            return back();
        }

        Toast::success(match ($result) {
            WifiUpdateResult::Applied => "{$changed} berhasil diubah.",
            WifiUpdateResult::Queued => 'ONT sedang offline; perubahan Wi-Fi akan diterapkan saat ONT terhubung kembali.',
            WifiUpdateResult::Unconfirmed => 'Perintah sudah dikirim ke RACS, tetapi ONT belum mengonfirmasi karena sesi TR-069 sedang sibuk. Perubahan biasanya terterapkan dalam 1-2 menit; cek lagi lewat detail Wi-Fi.',
        });

        return back();
    }

    private function ensureOnt(Asset $asset): void
    {
        abort_unless($asset->type === AssetType::Ont && $asset->status === AssetStatus::Installed, 422, 'Hanya ONT terpasang yang dapat dikelola via TR-069.');
    }
}
