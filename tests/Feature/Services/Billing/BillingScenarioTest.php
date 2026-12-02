<?php

namespace Tests\Feature\Services\Billing;

use App\Enums\BillingCycle;
use App\Enums\BillingMode;
use App\Jobs\Billing\GenerateCustomerInvoiceJob;
use App\Jobs\Billing\GenerateMonthlyInvoicesJob;
use App\Models\Customer;
use App\Models\Package;
use App\Services\Billing\InvoiceGeneratorService;
use App\Services\Settings\SettingService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

/**
 * Skenario penagihan pelanggan yang dipasang 2 Des 2026 pada paket Rp 120.000.
 */
class BillingScenarioTest extends TestCase
{
    use RefreshDatabase;

    private function customer(array $attributes): Customer
    {
        return Customer::factory()->for(Package::factory()->create(['price' => 120000]))->create([
            'installed_at' => '2026-12-02',
            'installed_on' => '2026-12-02',
            'due_days' => 0,
            ...$attributes,
        ]);
    }

    private function generator(): InvoiceGeneratorService
    {
        return $this->app->make(InvoiceGeneratorService::class);
    }

    public function test_postpaid_first_invoice_is_prorated_and_issued_three_days_before_the_billing_date(): void
    {
        $this->app->make(SettingService::class)->set('billing', 'issue_days_before', '3');
        $customer = $this->customer(['billing_mode' => BillingMode::Postpaid, 'billing_cycle' => BillingCycle::Fixed, 'billing_day' => 20]);

        // Sebelum 17 Des belum ada invoice, baik oleh penagih harian maupun penerbit.
        foreach (['2026-12-02', '2026-12-10', '2026-12-16'] as $date) {
            $this->travelTo($date);
            Queue::fake([GenerateCustomerInvoiceJob::class]);
            (new GenerateMonthlyInvoicesJob)->handle();
            Queue::assertNothingPushed();
            $this->assertNull($this->generator()->generateFor($customer, CarbonImmutable::today()), $date);
        }

        $this->travelTo('2026-12-17');
        Queue::fake([GenerateCustomerInvoiceJob::class]);
        (new GenerateMonthlyInvoicesJob)->handle();
        Queue::assertPushed(GenerateCustomerInvoiceJob::class, 1);

        $invoice = $this->generator()->generateFor($customer, CarbonImmutable::today());

        $this->assertSame('2026-12-02', $invoice->period_start->toDateString());
        $this->assertSame('2026-12-19', $invoice->period_end->toDateString());
        $this->assertSame('2026-12-20', $invoice->due_date->toDateString());
        $this->assertTrue($invoice->is_prorated);
        $this->assertSame(18, $invoice->prorata_days);
        $this->assertSame(30, $invoice->period_days);
        $this->assertSame(72000, $invoice->total);
    }

    public function test_prepaid_is_billed_in_full_on_install_day_and_again_on_the_same_date_next_month(): void
    {
        $customer = $this->customer(['billing_mode' => BillingMode::Prepaid, 'billing_cycle' => BillingCycle::Anniversary, 'billing_day' => 2]);

        $this->travelTo('2026-12-02');
        $first = $this->generator()->generateFor($customer, CarbonImmutable::today());
        $this->assertSame('2026-12-02', $first->period_start->toDateString());
        $this->assertSame('2027-01-01', $first->period_end->toDateString());
        $this->assertFalse($first->is_prorated);
        $this->assertSame(120000, $first->total);

        // Tidak terbit lagi sampai tanggal yang sama bulan depan.
        $this->travelTo('2026-12-20');
        Queue::fake([GenerateCustomerInvoiceJob::class]);
        (new GenerateMonthlyInvoicesJob)->handle();
        Queue::assertNothingPushed();

        $this->travelTo('2027-01-02');
        $second = $this->generator()->generateFor($customer, CarbonImmutable::today());
        $this->assertSame('2027-01-02', $second->period_start->toDateString());
        $this->assertSame('2027-02-01', $second->period_end->toDateString());
        $this->assertSame(120000, $second->total);
    }
}
