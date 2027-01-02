<?php

namespace App\Services\Network;

use App\Enums\CustomerStatus;
use App\Enums\InvoiceStatus;
use App\Models\Customer;
use App\Services\Mikrotik\MikrotikService;
use App\Services\Whatsapp\CustomerNotifier;
use Carbon\CarbonImmutable;

/**
 * Logika Auto-Isolir, Janji Bayar, dan Auto-Open pelanggan PPPoE.
 * Router diubah lebih dulu; status di database baru diperbarui setelah router berhasil,
 * sehingga kegagalan router membuat job dicoba ulang tanpa data yang menyimpang.
 */
class IsolationService
{
    public function __construct(private readonly CustomerNotifier $notifier) {}

    /**
     * Ada invoice belum lunas yang jatuh temponya sudah lewat.
     */
    public function hasOverdueInvoices(Customer $customer, ?CarbonImmutable $today = null): bool
    {
        return $customer->invoices()
            ->whereIn('status', [InvoiceStatus::Unpaid, InvoiceStatus::Partial])
            ->where('due_date', '<', ($today ?? CarbonImmutable::today())->startOfDay())
            ->exists();
    }

    /**
     * Pelanggan masih dalam masa Janji Bayar (sampai dan termasuk tanggal janji).
     */
    public function isUnderPromise(Customer $customer, ?CarbonImmutable $today = null): bool
    {
        return $customer->promise_to_pay_until !== null
            && CarbonImmutable::parse($customer->promise_to_pay_until)->startOfDay()->greaterThanOrEqualTo(($today ?? CarbonImmutable::today())->startOfDay());
    }

    /**
     * Apakah pelanggan wajib diisolir (aktif, lewat jatuh tempo, tidak di-bypass, dan tidak dalam masa Janji Bayar).
     */
    public function shouldIsolate(Customer $customer, ?CarbonImmutable $today = null): bool
    {
        return $customer->status === CustomerStatus::Active
            && ! $customer->trashed()
            && ! $customer->is_isolation_bypassed
            && ! $this->isUnderPromise($customer, $today)
            && $this->hasOverdueInvoices($customer, $today);
    }

    /**
     * Apakah pelanggan terisolir boleh dibuka (lunas semua tunggakan, sedang Janji Bayar,
     * atau di-bypass dan isolirnya bukan isolir manual).
     */
    public function canReopen(Customer $customer, ?CarbonImmutable $today = null): bool
    {
        return $customer->status === CustomerStatus::Isolated
            && ! $customer->trashed()
            && (($customer->is_isolation_bypassed && ! $customer->is_manually_isolated) || $this->isUnderPromise($customer, $today) || ! $this->hasOverdueInvoices($customer, $today));
    }

    /**
     * Pindahkan pelanggan ke profile isolir router.
     */
    public function isolate(Customer $customer): void
    {
        $customer->loadMissing('router');

        MikrotikService::forRouter($customer->router)->setPppoeProfile($customer, $customer->router->isolir_profile);

        $customer->update(['status' => CustomerStatus::Isolated, 'isolated_at' => now(), 'is_manually_isolated' => false]);

        $this->notifier->isolated($customer);
    }

    /**
     * Kembalikan pelanggan ke profile paket normal.
     */
    public function reopen(Customer $customer): void
    {
        $customer->loadMissing(['router', 'package']);

        MikrotikService::forRouter($customer->router)->setPppoeProfile($customer, $customer->package->mikrotik_profile);

        $customer->update(['status' => CustomerStatus::Active, 'isolated_at' => null, 'is_manually_isolated' => false]);

        $this->notifier->reopened($customer);
    }
}
