<?php

namespace Tests\Feature;

use App\Enums\CustomerStatus;
use App\Enums\InvoiceStatus;
use App\Jobs\Network\IsolateCustomerJob;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Package;
use App\Models\WhatsappMessage;
use App\Services\Settings\SettingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class ManualInvoiceTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        $this->travelTo('2026-11-30 09:00');
        Queue::fake();
        $this->app->make(SettingService::class)->set('billing', 'mode', 'postpaid');
    }

    private function customer(array $attributes = []): Customer
    {
        return Customer::factory()->for(Package::factory()->create(['name' => 'Home 10', 'price' => 150000]))->create([
            'billing_day' => 29,
            'due_days' => 0,
            'installed_at' => '2026-11-01',
            'whatsapp' => '6281234567890',
            ...$attributes,
        ]);
    }

    /**
     * @return array<string, string>
     */
    private function payload(array $overrides = []): array
    {
        return ['period_start' => '2026-10-29', 'period_end' => '2026-11-28', 'due_date' => '2026-11-29', ...$overrides];
    }

    public function test_defaults_propose_the_period_that_just_ended_and_the_package_price(): void
    {
        $customer = $this->customer(['installed_at' => '2026-10-01']);

        $this->actingAs($this->admin())->getJson("/customers/{$customer->id}/manual-invoice")
            ->assertOk()
            ->assertJson(['period_start' => '2026-10-29', 'period_end' => '2026-11-28', 'due_date' => '2026-11-30', 'amount' => 150000, 'existing' => null, 'package' => 'Home 10']);
    }

    public function test_defaults_are_prorated_from_the_billing_start_inside_the_cycle(): void
    {
        // Siklus yang ditagih 29 Okt – 28 Nov (31 hari); layanan baru mulai 14 Nov = 15 hari.
        $customer = $this->customer(['installed_at' => '2026-11-14']);

        $this->actingAs($this->admin())->getJson("/customers/{$customer->id}/manual-invoice")
            ->assertOk()
            ->assertJson(['period_start' => '2026-11-14', 'period_end' => '2026-11-28', 'amount' => 72581, 'monthly_price' => 150000, 'prorata_days' => 15, 'period_days' => 31]);
    }

    public function test_defaults_move_to_the_cycle_of_a_future_billing_start(): void
    {
        // Awal penagihan 20 Des jatuh setelah siklus yang sedang ditagih: usulannya siklus 29 Nov – 28 Des, mulai 20 Des.
        $customer = $this->customer(['installed_at' => '2026-12-20']);

        $this->actingAs($this->admin())->getJson("/customers/{$customer->id}/manual-invoice")
            ->assertOk()
            ->assertJson(['period_start' => '2026-12-20', 'period_end' => '2026-12-28', 'prorata_days' => 9, 'period_days' => 30, 'amount' => 45000]);
    }

    public function test_a_prorated_manual_invoice_is_recorded_as_prorata(): void
    {
        $customer = $this->customer(['installed_at' => '2026-11-14']);

        $this->actingAs($this->admin())->post("/customers/{$customer->id}/manual-invoice", $this->payload(['period_start' => '2026-11-14', 'due_date' => '2026-12-05', 'amount' => 72581]))->assertSessionHasNoErrors();

        $invoice = Invoice::where('customer_id', $customer->id)->sole();
        $this->assertTrue($invoice->is_prorated);
        $this->assertSame(15, $invoice->prorata_days);
        $this->assertSame(31, $invoice->period_days);
        $this->assertSame(72581, $invoice->total);
    }

    public function test_a_custom_amount_is_not_marked_as_prorata(): void
    {
        $customer = $this->customer(['installed_at' => '2026-11-14']);

        $this->actingAs($this->admin())->post("/customers/{$customer->id}/manual-invoice", $this->payload(['period_start' => '2026-11-14', 'due_date' => '2026-12-05', 'amount' => 100000]))->assertSessionHasNoErrors();

        $this->assertFalse(Invoice::where('customer_id', $customer->id)->sole()->is_prorated);
    }

    public function test_an_overdue_due_date_creates_the_invoice_and_isolates_the_customer(): void
    {
        $customer = $this->customer();

        $this->actingAs($this->admin())->post("/customers/{$customer->id}/manual-invoice", $this->payload())->assertSessionHasNoErrors();

        $invoice = Invoice::where('customer_id', $customer->id)->sole();
        $this->assertSame(InvoiceStatus::Unpaid, $invoice->status);
        $this->assertSame('2026-11-29', $invoice->due_date->toDateString());
        $this->assertSame('2026-11-30', $invoice->issue_date->toDateString());
        $this->assertSame(150000, $invoice->total);
        Queue::assertPushed(IsolateCustomerJob::class, fn ($job) => $job->customer->is($customer));
        $this->assertSame(0, WhatsappMessage::count(), 'pesan isolir dikirim oleh job isolir, bukan pesan tagihan');
    }

    public function test_a_future_due_date_neither_messages_nor_isolates_the_customer(): void
    {
        $customer = $this->customer();

        $this->actingAs($this->admin())->post("/customers/{$customer->id}/manual-invoice", $this->payload(['due_date' => '2026-12-05']))->assertSessionHasNoErrors();

        Queue::assertNotPushed(IsolateCustomerJob::class);
        $this->assertSame(1, Invoice::where('customer_id', $customer->id)->count());
        $this->assertSame(0, WhatsappMessage::count());
    }

    public function test_customer_under_a_payment_promise_is_not_isolated(): void
    {
        $customer = $this->customer(['promise_to_pay_until' => '2026-12-10']);

        $this->actingAs($this->admin())->post("/customers/{$customer->id}/manual-invoice", $this->payload())->assertSessionHasNoErrors();

        $this->assertSame(1, Invoice::where('customer_id', $customer->id)->count());
        Queue::assertNotPushed(IsolateCustomerJob::class);
    }

    public function test_a_period_that_is_already_billed_is_rejected(): void
    {
        $customer = $this->customer();
        Invoice::factory()->for($customer)->create(['period_start' => '2026-10-29', 'period_end' => '2026-11-28']);

        $this->actingAs($this->admin())->post("/customers/{$customer->id}/manual-invoice", $this->payload())->assertSessionHasErrors('period_end');

        $this->assertSame(1, Invoice::count());
        Queue::assertNotPushed(IsolateCustomerJob::class);
    }

    public function test_inactive_customer_cannot_be_billed(): void
    {
        $customer = $this->customer(['status' => CustomerStatus::Inactive]);

        $this->actingAs($this->admin())->post("/customers/{$customer->id}/manual-invoice", $this->payload())->assertSessionHasErrors('period_start');

        $this->assertSame(0, Invoice::count());
    }

    public function test_dates_are_validated(): void
    {
        $customer = $this->customer();

        $this->actingAs($this->admin())->post("/customers/{$customer->id}/manual-invoice", $this->payload(['period_end' => '2026-10-01']))->assertSessionHasErrors('period_end');
        $this->actingAs($this->admin())->post("/customers/{$customer->id}/manual-invoice", $this->payload(['due_date' => '2026-10-01']))->assertSessionHasErrors('due_date');
        $this->actingAs($this->admin())->post("/customers/{$customer->id}/manual-invoice", $this->payload(['amount' => '0']))->assertSessionHasErrors('amount');
    }

    public function test_a_custom_amount_is_used_and_the_action_is_logged(): void
    {
        $customer = $this->customer();

        $this->actingAs($this->admin())->post("/customers/{$customer->id}/manual-invoice", $this->payload(['amount' => 90000]))->assertSessionHasNoErrors();

        $this->assertSame(90000, Invoice::sole()->total);
        $this->assertDatabaseHas('activity_log', ['log_name' => 'Invoice']);
    }

    public function test_a_technician_cannot_create_manual_invoices(): void
    {
        $customer = $this->customer();

        $this->actingAs($this->userWithRole('Teknisi'))->post("/customers/{$customer->id}/manual-invoice", $this->payload())->assertForbidden();

        $this->assertSame(0, Invoice::count());
    }
}
