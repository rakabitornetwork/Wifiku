<?php

namespace Tests\Feature\Jobs\Billing;

use App\Enums\CustomerStatus;
use App\Jobs\Billing\GenerateCustomerInvoiceJob;
use App\Jobs\Billing\GenerateMonthlyInvoicesJob;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Package;
use App\Services\Settings\SettingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class GenerateMonthlyInvoicesJobTest extends TestCase
{
    use RefreshDatabase;

    public function test_dispatches_only_for_billable_customers_without_a_current_invoice(): void
    {
        $this->travelTo('2026-11-05');
        Queue::fake([GenerateCustomerInvoiceJob::class]);

        $due = Customer::factory()->create(['installed_at' => '2026-01-01']);
        $isolated = Customer::factory()->create(['installed_at' => '2026-01-01', 'status' => CustomerStatus::Isolated]);
        $alreadyBilled = Customer::factory()->create(['installed_at' => '2026-01-01']);
        Invoice::factory()->for($alreadyBilled)->create(['period_start' => '2026-11-01']);
        Customer::factory()->create(['installed_at' => '2026-01-01', 'status' => CustomerStatus::Inactive]);
        Customer::factory()->create(['installed_at' => '2026-11-20']);

        (new GenerateMonthlyInvoicesJob)->handle();

        Queue::assertPushed(GenerateCustomerInvoiceJob::class, 2);
        Queue::assertPushed(GenerateCustomerInvoiceJob::class, fn ($job) => $job->customer->is($due) && $job->today->toDateString() === '2026-11-05');
        Queue::assertPushed(GenerateCustomerInvoiceJob::class, fn ($job) => $job->customer->is($isolated));
    }

    public function test_postpaid_dispatches_only_for_customers_whose_finished_period_is_unbilled(): void
    {
        $this->travelTo('2026-12-20 08:00');
        Queue::fake([GenerateCustomerInvoiceJob::class]);

        $due = Customer::factory()->create(['billing_day' => 20, 'installed_at' => '2022-01-01']);
        $partial = Customer::factory()->create(['billing_day' => 20, 'installed_at' => '2026-11-25']);
        Customer::factory()->create(['billing_day' => 20, 'installed_at' => '2026-12-20']);
        $billed = Customer::factory()->create(['billing_day' => 20, 'installed_at' => '2022-01-01']);
        Invoice::factory()->for($billed)->create(['period_start' => '2026-11-20', 'period_end' => '2026-12-19']);

        (new GenerateMonthlyInvoicesJob)->handle();

        Queue::assertPushed(GenerateCustomerInvoiceJob::class, 2);
        Queue::assertPushed(GenerateCustomerInvoiceJob::class, fn ($job) => $job->customer->is($due));
        Queue::assertPushed(GenerateCustomerInvoiceJob::class, fn ($job) => $job->customer->is($partial));
    }

    public function test_postpaid_lead_days_pull_in_customers_whose_billing_date_is_near(): void
    {
        $this->travelTo('2026-11-30 08:00');
        Queue::fake([GenerateCustomerInvoiceJob::class]);
        app(SettingService::class)->set('billing', 'issue_days_before', '3');

        $soon = Customer::factory()->create(['billing_day' => 3, 'installed_at' => '2026-11-03']);
        Customer::factory()->create(['billing_day' => 10, 'installed_at' => '2026-11-10']);
        $tomorrow = Customer::factory()->create(['billing_day' => 1, 'installed_at' => '2026-11-01']);

        (new GenerateMonthlyInvoicesJob)->handle();

        Queue::assertPushed(GenerateCustomerInvoiceJob::class, 2);
        Queue::assertPushed(GenerateCustomerInvoiceJob::class, fn ($job) => $job->customer->is($soon));
        Queue::assertPushed(GenerateCustomerInvoiceJob::class, fn ($job) => $job->customer->is($tomorrow));
    }

    public function test_customers_on_a_free_package_are_not_billed(): void
    {
        $this->travelTo('2026-11-05');
        Queue::fake([GenerateCustomerInvoiceJob::class]);

        $paying = Customer::factory()->create(['installed_at' => '2026-01-01']);
        Customer::factory()->for(Package::factory()->create(['price' => 0]))->create(['installed_at' => '2026-01-01']);

        (new GenerateMonthlyInvoicesJob)->handle();

        Queue::assertPushed(GenerateCustomerInvoiceJob::class, 1);
        Queue::assertPushed(GenerateCustomerInvoiceJob::class, fn ($job) => $job->customer->is($paying));
    }

    public function test_end_to_end_run_creates_one_invoice_per_customer_even_when_repeated(): void
    {
        $this->travelTo('2026-11-01 00:10');
        Customer::factory()->count(3)->create(['installed_at' => '2026-01-01', 'billing_day' => 1]);

        (new GenerateMonthlyInvoicesJob)->handle();
        (new GenerateMonthlyInvoicesJob)->handle();

        $this->assertSame(3, Invoice::count());
    }
}
