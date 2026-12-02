<?php

namespace App\Jobs\Billing;

use App\Enums\CustomerStatus;
use App\Models\Customer;
use App\Services\Billing\InvoiceGeneratorService;
use Carbon\CarbonImmutable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Support\Collection;

/**
 * Dijalankan harian: men-dispatch GenerateCustomerInvoiceJob untuk setiap pelanggan yang siklus berjalannya belum ditagih.
 */
class GenerateMonthlyInvoicesJob implements ShouldQueue
{
    use Queueable;

    /**
     * The number of times the job may be attempted.
     */
    public int $tries = 1;

    /**
     * The number of seconds the job can run before timing out.
     */
    public int $timeout = 120;

    /**
     * Execute the job.
     *
     * Mode mengikuti pelanggan (atau pengaturan sistem bila kosong). Bayar di muka: pelanggan tanpa invoice yang berakhir
     * pada/setelah hari ini. Bayar di akhir: pelanggan yang periode sebelumnya (yang baru selesai) belum ditagih dan layanannya sudah berjalan selama periode itu.
     */
    public function handle(): void
    {
        $today = CarbonImmutable::today();
        $generator = app(InvoiceGeneratorService::class);

        Customer::query()
            ->whereIn('status', [CustomerStatus::Active, CustomerStatus::Isolated])
            ->where('installed_at', '<=', $today)
            ->whereHas('package', fn ($query) => $query->withTrashed()->where('price', '>', 0))
            ->withMax('invoices', 'period_end')
            ->chunkById(200, function (Collection $customers) use ($today, $generator): void {
                foreach ($customers as $customer) {
                    $lastBilled = $customer->invoices_max_period_end;

                    if ($generator->isPostpaid($customer->billing_mode)) {
                        if (! $this->isDue($generator, $customer, $today)) {
                            continue;
                        }
                    } elseif ($lastBilled !== null && CarbonImmutable::parse($lastBilled)->startOfDay()->greaterThanOrEqualTo($today)) {
                        // Bayar di muka: siklus berjalan sudah punya invoice.
                        continue;
                    }

                    GenerateCustomerInvoiceJob::dispatch($customer, $today);
                }
            });
    }

    /**
     * Bayar di akhir: periode yang baru selesai sudah dilayani dan belum ada invoice yang mencakupnya.
     */
    private function isDue(InvoiceGeneratorService $generator, Customer $customer, CarbonImmutable $today): bool
    {
        [, $cycleEnd] = $generator->billableCycle($customer->billing_day, $today, $customer->billing_mode);

        if (CarbonImmutable::parse($customer->installed_at)->startOfDay()->greaterThan($cycleEnd)) {
            return false;
        }

        $lastBilled = $customer->invoices_max_period_end;

        return $lastBilled === null || CarbonImmutable::parse($lastBilled)->startOfDay()->lessThan($cycleEnd);
    }
}
