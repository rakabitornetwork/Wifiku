<?php

namespace Tests\Feature;

use App\Enums\CustomerStatus;
use App\Enums\InvoiceStatus;
use App\Jobs\Billing\SendDueDateRemindersJob;
use App\Jobs\Network\IsolateCustomerJob;
use App\Jobs\Network\ProcessOverdueCustomersJob;
use App\Jobs\Network\ReopenCustomerJob;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\MessageTemplate;
use App\Models\User;
use App\Models\WhatsappMessage;
use App\Services\Network\IsolationService;
use App\Services\Whatsapp\CustomerNotifier;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Inertia\Testing\AssertableInertia as Assert;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class IsolationBypassTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Queue::fake();
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function overdueCustomer(array $attributes = []): Customer
    {
        $customer = Customer::factory()->create($attributes);
        Invoice::factory()->for($customer)->create(['due_date' => today()->subDays(3), 'status' => InvoiceStatus::Unpaid]);

        return $customer->refresh();
    }

    public function test_bypassed_customers_are_skipped_by_automatic_isolation(): void
    {
        $bypassed = $this->overdueCustomer(['is_isolation_bypassed' => true]);
        $regular = $this->overdueCustomer();

        (new ProcessOverdueCustomersJob)->handle();

        Queue::assertPushed(IsolateCustomerJob::class, 1);
        Queue::assertPushed(IsolateCustomerJob::class, fn (IsolateCustomerJob $job): bool => $job->customer->is($regular));
        $this->assertFalse(app(IsolationService::class)->shouldIsolate($bypassed));
    }

    public function test_overdue_manual_invoice_does_not_isolate_a_bypassed_customer(): void
    {
        $customer = Customer::factory()->create(['is_isolation_bypassed' => true]);

        $this->actingAs($this->owner())->post("/customers/{$customer->id}/manual-invoice", [
            'period_start' => today()->subMonth()->toDateString(),
            'period_end' => today()->subDays(5)->toDateString(),
            'due_date' => today()->subDay()->toDateString(),
            'amount' => 100000,
        ])->assertSessionHasNoErrors();

        $this->assertSame(1, $customer->invoices()->count());
        Queue::assertNotPushed(IsolateCustomerJob::class);
    }

    public function test_bulk_bypass_reopens_arrears_isolation_but_not_manual_isolation(): void
    {
        $active = Customer::factory()->create();
        $isolated = $this->overdueCustomer(['status' => CustomerStatus::Isolated]);
        $manual = $this->overdueCustomer(['status' => CustomerStatus::Isolated, 'is_manually_isolated' => true]);
        $untouched = Customer::factory()->create();

        $this->actingAs($this->admin())
            ->post('/customers/isolation-bypass', ['ids' => [$active->id, $isolated->id, $manual->id], 'enabled' => true])
            ->assertSessionHasNoErrors();

        $this->assertSame([$active->id, $isolated->id, $manual->id], Customer::where('is_isolation_bypassed', true)->orderBy('id')->pluck('id')->all());
        $this->assertFalse($untouched->refresh()->is_isolation_bypassed);
        Queue::assertPushed(ReopenCustomerJob::class, 1);
        Queue::assertPushed(ReopenCustomerJob::class, fn (ReopenCustomerJob $job): bool => $job->customer->is($isolated));
        $this->assertTrue(app(IsolationService::class)->canReopen($isolated->refresh()));
        $this->assertFalse(app(IsolationService::class)->canReopen($manual->refresh()));
        $this->assertDatabaseHas('activity_log', ['description' => 'Bypass isolir diaktifkan untuk 3 pelanggan']);
    }

    public function test_disabling_for_the_whole_filter_only_touches_matching_customers(): void
    {
        $matching = $this->overdueCustomer(['name' => 'Budi', 'is_isolation_bypassed' => true]);
        $other = Customer::factory()->create(['name' => 'Siti', 'is_isolation_bypassed' => true]);

        $this->actingAs($this->owner())
            ->post('/customers/isolation-bypass', ['select_all' => true, 'search' => 'Budi', 'bypass' => '1', 'enabled' => false])
            ->assertSessionHasNoErrors();

        $this->assertFalse($matching->refresh()->is_isolation_bypassed);
        $this->assertTrue($other->refresh()->is_isolation_bypassed);
        $this->assertTrue(app(IsolationService::class)->shouldIsolate($matching));
    }

    public function test_bulk_bypass_requires_permission_to_manage_customers(): void
    {
        $customer = Customer::factory()->create();

        $this->actingAs(User::factory()->create())->post('/customers/isolation-bypass', ['ids' => [$customer->id], 'enabled' => true])->assertForbidden();

        $this->assertFalse($customer->refresh()->is_isolation_bypassed);
    }

    public function test_customer_form_saves_bypass_and_reopens_the_service(): void
    {
        $customer = $this->overdueCustomer(['status' => CustomerStatus::Isolated]);

        $this->actingAs($this->owner())->put("/customers/{$customer->id}", [
            ...$customer->only(['router_id', 'package_id', 'name', 'whatsapp', 'pppoe_username']),
            'billing_cycle' => 'fixed', 'billing_day' => 1, 'due_days' => 7, 'installed_at' => '2026-11-15', 'status' => 'isolated',
            'is_isolation_bypassed' => true,
        ])->assertSessionHasNoErrors();

        $this->assertTrue($customer->refresh()->is_isolation_bypassed);
        Queue::assertPushed(ReopenCustomerJob::class, 1);
    }

    public function test_index_can_be_filtered_to_bypassed_customers(): void
    {
        $bypassed = Customer::factory()->create(['is_isolation_bypassed' => true]);
        Customer::factory()->create();

        $this->actingAs($this->owner())->get('/customers?bypass=1')->assertInertia(fn (Assert $page) => $page
            ->has('customers.data', 1)
            ->where('customers.data.0.id', $bypassed->id)
            ->where('customers.data.0.is_isolation_bypassed', true)
            ->where('filters.bypass', '1'));
    }

    public function test_due_today_reminder_keeps_the_payment_request_without_the_isolation_warning(): void
    {
        $customer = Customer::factory()->create(['is_isolation_bypassed' => true]);
        Invoice::factory()->for($customer)->create(['due_date' => today(), 'status' => InvoiceStatus::Unpaid]);

        app()->call([new SendDueDateRemindersJob, 'handle']);

        $body = WhatsappMessage::sole()->body;
        $link = route('isolir.show', $customer->customer_code);
        $this->assertStringContainsString("Mohon lunasi hari ini.\nKode pelanggan: {$customer->customer_code}", $body);
        $this->assertStringContainsString($link, $body);
        $this->assertStringNotContainsStringIgnoringCase('isolir', str_replace($link, '', $body));
    }

    public function test_regular_customers_still_receive_the_isolation_warning(): void
    {
        $invoice = Invoice::factory()->for(Customer::factory()->create())->create();

        app(CustomerNotifier::class)->invoiceReminder($invoice);

        $this->assertStringContainsString('agar layanan tidak terisolir otomatis.', WhatsappMessage::sole()->body);
    }

    /**
     * @return array<string, array{string, string}>
     */
    public static function customisedReminders(): array
    {
        return [
            'kalimat isolir dibuang utuh' => ["Halo Kak. Layanan akan diisolir bila telat. Terima kasih.\nBayar: {link_bayar}", "Halo Kak. Terima kasih.\nBayar: LINK"],
            'baris isolir dibuang' => ["Tagihan Kakak.\nHindari ISOLIR!\nBayar: {link_bayar}", "Tagihan Kakak.\nBayar: LINK"],
            'anak kalimat dibuang' => ['Segera bayar di {link_bayar} supaya tidak diputus.', 'Segera bayar di LINK.'],
        ];
    }

    #[DataProvider('customisedReminders')]
    public function test_isolation_warning_is_removed_from_customised_templates(string $template, string $expected): void
    {
        MessageTemplate::create(['key' => 'invoice_reminder', 'body' => $template]);
        $customer = Customer::factory()->create(['is_isolation_bypassed' => true]);

        app(CustomerNotifier::class)->invoiceReminder(Invoice::factory()->for($customer)->create());

        $this->assertSame($expected, str_replace(route('isolir.show', $customer->customer_code), 'LINK', WhatsappMessage::sole()->body));
    }

    public function test_default_text_is_used_when_the_payment_link_sits_inside_the_warning(): void
    {
        MessageTemplate::create(['key' => 'invoice_reminder', 'body' => 'Layanan akan diisolir, bayar di {link_bayar}']);
        $customer = Customer::factory()->create(['is_isolation_bypassed' => true]);

        app(CustomerNotifier::class)->invoiceReminder(Invoice::factory()->for($customer)->create());

        $body = WhatsappMessage::sole()->body;
        $this->assertStringContainsString(route('isolir.show', $customer->customer_code), $body);
        $this->assertStringContainsString('Mohon lakukan pembayaran sebelum jatuh tempo.', $body);
    }
}
