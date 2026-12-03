<?php

namespace Tests\Feature;

use App\Enums\InvoiceStatus;
use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Jobs\Notification\SendWhatsappMessageJob;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\WhatsappMessage;
use App\Services\Settings\SettingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class PaymentReceiptWhatsappTest extends TestCase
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

    private function paidInvoice(array $customer = []): array
    {
        $customer = Customer::factory()->create(['name' => 'Nok Jul', 'whatsapp' => '6281234567890', ...$customer]);
        $invoice = Invoice::factory()->for($customer)->create(['total' => 200000, 'amount_paid' => 200000, 'status' => InvoiceStatus::Paid]);
        $payment = Payment::factory()->create(['invoice_id' => $invoice->id, 'customer_id' => $customer->id, 'method' => PaymentMethod::Cash, 'amount' => 200000, 'status' => PaymentStatus::Paid, 'paid_at' => now()]);

        return [$invoice, $payment];
    }

    public function test_options_list_the_paid_payments_and_gateway_status(): void
    {
        [$invoice, $payment] = $this->paidInvoice();
        Payment::factory()->create(['invoice_id' => $invoice->id, 'customer_id' => $invoice->customer_id, 'status' => PaymentStatus::Pending]);

        $this->actingAs($this->admin())->getJson("/invoices/{$invoice->id}/receipt-whatsapp")
            ->assertOk()
            ->assertJson(['phone' => '6281234567890', 'configured' => true, 'name' => 'Nok Jul'])
            ->assertJsonCount(1, 'payments')
            ->assertJsonPath('payments.0.id', $payment->id)
            ->assertJsonPath('payments.0.amount', 200000);
    }

    public function test_the_receipt_is_sent_immediately_and_ignores_the_automatic_switch(): void
    {
        $this->app->make(SettingService::class)->set('notify', 'payment', '0');
        [$invoice, $payment] = $this->paidInvoice();

        $this->actingAs($this->admin())->post("/invoices/{$invoice->id}/receipt-whatsapp", ['payment_id' => $payment->id])->assertSessionHasNoErrors();

        $message = WhatsappMessage::sole();
        $this->assertSame('6281234567890', $message->phone);
        $this->assertStringContainsString($invoice->invoice_number, $message->body);
        $this->assertStringContainsString($payment->merchant_ref, $message->body);
        $this->assertStringContainsString('LUNAS', $message->body);
        $this->assertNull($message->scheduled_at);
        Queue::assertPushed(SendWhatsappMessageJob::class, fn ($job) => $job->delay === null);
        $this->assertDatabaseHas('activity_log', ['log_name' => 'Pesan', 'description' => "Kirim WhatsApp manual (bukti bayar {$payment->merchant_ref}) ke Nok Jul ({$invoice->customer->customer_code})"]);
    }

    public function test_a_partial_payment_receipt_shows_the_remaining_bill(): void
    {
        $customer = Customer::factory()->create(['whatsapp' => '6281234567890']);
        $invoice = Invoice::factory()->for($customer)->create(['total' => 200000, 'amount_paid' => 50000, 'status' => InvoiceStatus::Partial]);
        $payment = Payment::factory()->create(['invoice_id' => $invoice->id, 'customer_id' => $customer->id, 'amount' => 50000, 'status' => PaymentStatus::Paid, 'paid_at' => now()]);

        $this->actingAs($this->admin())->post("/invoices/{$invoice->id}/receipt-whatsapp", ['payment_id' => $payment->id])->assertSessionHasNoErrors();

        $this->assertStringContainsString('Sisa tagihan', WhatsappMessage::sole()->body);
    }

    public function test_nothing_is_sent_when_whatsapp_is_off_or_the_customer_has_no_number(): void
    {
        [$invoice, $payment] = $this->paidInvoice(['whatsapp' => '']);
        $this->actingAs($this->admin())->post("/invoices/{$invoice->id}/receipt-whatsapp", ['payment_id' => $payment->id])->assertRedirect();
        $this->assertSame(0, WhatsappMessage::count());

        $this->app->make(SettingService::class)->set('whatsapp', 'base_url', '');
        [$invoice, $payment] = $this->paidInvoice();
        $this->actingAs($this->admin())->post("/invoices/{$invoice->id}/receipt-whatsapp", ['payment_id' => $payment->id])->assertRedirect();
        $this->assertSame(0, WhatsappMessage::count());
    }

    public function test_a_pending_payment_or_a_payment_of_another_invoice_is_rejected(): void
    {
        [$invoice] = $this->paidInvoice();
        $pending = Payment::factory()->create(['invoice_id' => $invoice->id, 'customer_id' => $invoice->customer_id, 'status' => PaymentStatus::Pending]);
        [, $foreign] = $this->paidInvoice();
        $admin = $this->admin();

        $this->actingAs($admin)->post("/invoices/{$invoice->id}/receipt-whatsapp", ['payment_id' => $pending->id])->assertRedirect();
        $this->actingAs($admin)->post("/invoices/{$invoice->id}/receipt-whatsapp", ['payment_id' => $foreign->id])->assertSessionHasErrors('payment_id');
        $this->actingAs($admin)->post("/invoices/{$invoice->id}/receipt-whatsapp", [])->assertSessionHasErrors('payment_id');
        $this->assertSame(0, WhatsappMessage::count());
    }

    public function test_users_without_collect_permission_are_forbidden(): void
    {
        [$invoice, $payment] = $this->paidInvoice();
        $teknisi = $this->userWithRole('Teknisi');

        $this->actingAs($teknisi)->getJson("/invoices/{$invoice->id}/receipt-whatsapp")->assertForbidden();
        $this->actingAs($teknisi)->post("/invoices/{$invoice->id}/receipt-whatsapp", ['payment_id' => $payment->id])->assertForbidden();
    }
}
