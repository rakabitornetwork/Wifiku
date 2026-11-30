<?php

namespace Tests\Feature;

use App\Enums\CustomerStatus;
use App\Enums\InvoiceStatus;
use App\Jobs\Network\ReopenCustomerJob;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Package;
use App\Models\Payment;
use App\Models\VpnAccount;
use App\Services\Billing\InvoiceGeneratorService;
use App\Services\Settings\SettingService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class InvoiceDeletionTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    public function test_an_unpaid_invoice_is_permanently_deleted_with_its_items_and_logged(): void
    {
        $invoice = Invoice::factory()->create();
        $invoice->items()->create(['type' => 'package', 'description' => 'Paket', 'quantity' => 1, 'unit_price' => 200000, 'amount' => 200000]);

        $this->actingAs($this->admin())->delete("/invoices/{$invoice->id}")->assertRedirect();

        $this->assertNull(Invoice::withTrashed()->find($invoice->id));
        $this->assertDatabaseMissing('invoice_items', ['invoice_id' => $invoice->id]);
        $this->assertDatabaseHas('activity_log', ['log_name' => 'Invoice', 'description' => "Hapus permanen invoice {$invoice->invoice_number} ({$invoice->customer->customer_code})"]);
    }

    public function test_a_cancelled_invoice_can_be_deleted_and_frees_its_period_for_billing(): void
    {
        $this->travelTo('2026-12-20 08:00');
        $this->app->make(SettingService::class)->set('billing', 'mode', 'postpaid');
        $customer = Customer::factory()->for(Package::factory()->create(['price' => 150000]))->create(['billing_day' => 20, 'installed_at' => '2026-11-01']);
        $cancelled = Invoice::factory()->for($customer)->create(['period_start' => '2026-11-20', 'period_end' => '2026-12-19', 'status' => InvoiceStatus::Cancelled]);
        $generator = $this->app->make(InvoiceGeneratorService::class);

        $this->assertSame($cancelled->id, $generator->generateFor($customer, CarbonImmutable::today())->id, 'invoice batal memesan periodenya');

        $this->actingAs($this->admin())->delete("/invoices/{$cancelled->id}")->assertRedirect();

        $new = $generator->generateFor($customer->fresh(), CarbonImmutable::today());
        $this->assertNotNull($new);
        $this->assertNotSame($cancelled->id, $new->id);
        $this->assertSame('2026-12-19', $new->period_end->toDateString());
    }

    public function test_invoices_with_payments_are_not_deleted(): void
    {
        $paid = Invoice::factory()->create(['status' => InvoiceStatus::Paid, 'amount_paid' => 200000]);
        $partial = Invoice::factory()->create(['status' => InvoiceStatus::Partial, 'amount_paid' => 50000]);
        $unpaidWithPayment = Invoice::factory()->create(['amount_paid' => 0]);
        Payment::factory()->for($unpaidWithPayment)->create();

        foreach ([$paid, $partial, $unpaidWithPayment] as $invoice) {
            $this->actingAs($this->admin())->delete("/invoices/{$invoice->id}")->assertRedirect();
            $this->assertNotNull(Invoice::withTrashed()->find($invoice->id), "{$invoice->invoice_number} harus tetap ada");
        }
    }

    public function test_vpn_invoices_are_not_deleted_here(): void
    {
        $invoice = Invoice::factory()->create(['customer_id' => null, 'vpn_account_id' => VpnAccount::factory()->create()->id]);

        $this->actingAs($this->admin())->delete("/invoices/{$invoice->id}")->assertRedirect();

        $this->assertNotNull(Invoice::find($invoice->id));
    }

    public function test_deleting_the_only_overdue_invoice_reopens_an_isolated_customer(): void
    {
        $customer = Customer::factory()->create(['status' => CustomerStatus::Isolated]);
        $invoice = Invoice::factory()->for($customer)->create(['due_date' => now()->subDay()]);

        $this->actingAs($this->admin())->delete("/invoices/{$invoice->id}")->assertRedirect();

        $this->assertSame(CustomerStatus::Active, $customer->fresh()->status);
    }

    public function test_a_customer_with_another_overdue_invoice_stays_isolated(): void
    {
        $customer = Customer::factory()->create(['status' => CustomerStatus::Isolated]);
        $deleted = Invoice::factory()->for($customer)->create(['period_start' => '2026-09-01', 'due_date' => now()->subDay()]);
        Invoice::factory()->for($customer)->create(['period_start' => '2026-10-01', 'due_date' => now()->subDay()]);

        $this->actingAs($this->admin())->delete("/invoices/{$deleted->id}")->assertRedirect();

        $this->assertSame(CustomerStatus::Isolated, $customer->fresh()->status);
    }

    public function test_an_active_customer_triggers_no_reopen_job(): void
    {
        Queue::fake();
        $invoice = Invoice::factory()->create();

        $this->actingAs($this->admin())->delete("/invoices/{$invoice->id}")->assertRedirect();

        Queue::assertNotPushed(ReopenCustomerJob::class);
    }

    public function test_a_technician_cannot_delete_invoices(): void
    {
        $invoice = Invoice::factory()->create();

        $this->actingAs($this->userWithRole('Teknisi'))->delete("/invoices/{$invoice->id}")->assertForbidden();

        $this->assertNotNull(Invoice::find($invoice->id));
    }
}
