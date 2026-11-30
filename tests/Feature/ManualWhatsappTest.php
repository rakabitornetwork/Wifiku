<?php

namespace Tests\Feature;

use App\Enums\InvoiceStatus;
use App\Jobs\Notification\SendWhatsappMessageJob;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\WhatsappMessage;
use App\Services\Settings\SettingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class ManualWhatsappTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();

        Queue::fake();
        $settings = $this->app->make(SettingService::class);
        $settings->set('whatsapp', 'base_url', 'http://wa.local:3000');
        $settings->set('whatsapp', 'instance', 'teslatech');
        $settings->set('whatsapp', 'api_key', 'rahasia', encrypted: true);
    }

    private function customer(array $attributes = []): Customer
    {
        return Customer::factory()->create(['name' => 'Nok Jul', 'whatsapp' => '6281234567890', ...$attributes]);
    }

    public function test_options_list_outstanding_invoices_and_gateway_status(): void
    {
        $customer = $this->customer();
        $open = Invoice::factory()->for($customer)->create(['total' => 150000, 'amount_paid' => 50000, 'status' => InvoiceStatus::Partial]);
        Invoice::factory()->for($customer)->create(['period_start' => '2026-10-01', 'status' => InvoiceStatus::Paid]);

        $this->actingAs($this->admin())->getJson("/customers/{$customer->id}/whatsapp")
            ->assertOk()
            ->assertJson(['phone' => '6281234567890', 'configured' => true])
            ->assertJsonCount(1, 'invoices')
            ->assertJsonPath('invoices.0.id', $open->id)
            ->assertJsonPath('invoices.0.remaining', 100000);
    }

    public function test_sending_an_invoice_message_is_immediate_and_ignores_the_automatic_switch(): void
    {
        $this->app->make(SettingService::class)->set('notify', 'invoice', '0');
        $customer = $this->customer();
        $invoice = Invoice::factory()->for($customer)->create();

        $this->actingAs($this->admin())->post("/customers/{$customer->id}/whatsapp", ['kind' => 'invoice', 'invoice_id' => $invoice->id])->assertSessionHasNoErrors();

        $message = WhatsappMessage::sole();
        $this->assertSame('invoice', $message->type->value);
        $this->assertSame('6281234567890', $message->phone);
        $this->assertStringContainsString($invoice->invoice_number, $message->body);
        $this->assertNull($message->scheduled_at);
        Queue::assertPushed(SendWhatsappMessageJob::class, fn ($job) => $job->delay === null);
        $this->assertDatabaseHas('activity_log', ['log_name' => 'Pesan']);
    }

    public function test_reminder_isolation_and_reopen_messages_use_their_templates(): void
    {
        $customer = $this->customer();
        $invoice = Invoice::factory()->for($customer)->create();
        $admin = $this->admin();

        foreach ([['reminder', 'Mengingatkan tagihan'], ['isolated', 'diisolir'], ['reopened', 'aktif kembali']] as [$kind, $expected]) {
            WhatsappMessage::query()->delete();
            $this->actingAs($admin)->post("/customers/{$customer->id}/whatsapp", ['kind' => $kind, 'invoice_id' => $invoice->id])->assertSessionHasNoErrors();
            $this->assertStringContainsString($expected, WhatsappMessage::sole()->body, $kind);
        }
    }

    public function test_free_text_is_sent_as_written(): void
    {
        $customer = $this->customer();

        $this->actingAs($this->admin())->post("/customers/{$customer->id}/whatsapp", ['kind' => 'custom', 'text' => 'Mohon konfirmasi pembayaran, terima kasih.'])->assertSessionHasNoErrors();

        $message = WhatsappMessage::sole();
        $this->assertSame('Mohon konfirmasi pembayaran, terima kasih.', $message->body);
        $this->assertNull($message->scheduled_at);
    }

    public function test_nothing_is_queued_when_the_gateway_is_off(): void
    {
        $this->app->make(SettingService::class)->set('whatsapp', 'enabled', '0');
        $customer = $this->customer();

        $this->actingAs($this->admin())->post("/customers/{$customer->id}/whatsapp", ['kind' => 'isolated'])->assertRedirect();

        $this->assertSame(0, WhatsappMessage::count());
        Queue::assertNothingPushed();
    }

    public function test_customers_without_a_phone_number_are_rejected(): void
    {
        $customer = $this->customer(['whatsapp' => '']);

        $this->actingAs($this->admin())->post("/customers/{$customer->id}/whatsapp", ['kind' => 'isolated'])->assertRedirect();

        $this->assertSame(0, WhatsappMessage::count());
    }

    public function test_an_invoice_that_is_paid_or_belongs_to_someone_else_is_rejected(): void
    {
        $customer = $this->customer();
        $paid = Invoice::factory()->for($customer)->create(['status' => InvoiceStatus::Paid]);
        $other = Invoice::factory()->create();

        foreach ([$paid->id, $other->id] as $invoiceId) {
            $this->actingAs($this->admin())->post("/customers/{$customer->id}/whatsapp", ['kind' => 'invoice', 'invoice_id' => $invoiceId])->assertRedirect();
        }

        $this->assertSame(0, WhatsappMessage::count());
    }

    public function test_the_kind_and_required_fields_are_validated(): void
    {
        $customer = $this->customer();
        $admin = $this->admin();

        $this->actingAs($admin)->post("/customers/{$customer->id}/whatsapp", ['kind' => 'salah'])->assertSessionHasErrors('kind');
        $this->actingAs($admin)->post("/customers/{$customer->id}/whatsapp", ['kind' => 'invoice'])->assertSessionHasErrors('invoice_id');
        $this->actingAs($admin)->post("/customers/{$customer->id}/whatsapp", ['kind' => 'custom'])->assertSessionHasErrors('text');
    }

    public function test_a_technician_cannot_send_manual_messages(): void
    {
        $customer = $this->customer();

        $this->actingAs($this->userWithRole('Teknisi'))->post("/customers/{$customer->id}/whatsapp", ['kind' => 'isolated'])->assertForbidden();

        $this->assertSame(0, WhatsappMessage::count());
    }
}
