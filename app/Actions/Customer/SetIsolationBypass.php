<?php

namespace App\Actions\Customer;

use App\Enums\CustomerStatus;
use App\Jobs\Network\ReopenCustomerJob;
use App\Models\Customer;

class SetIsolationBypass
{
    /**
     * Aktifkan atau matikan bypass isolir otomatis; mengembalikan false bila pelanggan sudah dalam keadaan itu.
     */
    public function handle(Customer $customer, bool $enabled): bool
    {
        if ((bool) $customer->is_isolation_bypassed === $enabled) {
            return false;
        }

        $customer->update(['is_isolation_bypassed' => $enabled]);
        $this->reopenIfIsolatedForArrears($customer);

        return true;
    }

    /**
     * Pelanggan yang terisolir karena tunggakan dibuka setelah bypass aktif; isolir manual tetap dibiarkan.
     */
    public function reopenIfIsolatedForArrears(Customer $customer): void
    {
        if ($customer->is_isolation_bypassed && $customer->status === CustomerStatus::Isolated && ! $customer->is_manually_isolated) {
            ReopenCustomerJob::dispatch($customer);
        }
    }
}
