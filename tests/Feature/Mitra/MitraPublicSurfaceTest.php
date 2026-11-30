<?php

namespace Tests\Feature\Mitra;

use App\Enums\InvoiceStatus;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\PaymentGateway;
use App\Models\WhatsappMessage;
use App\Services\Chat\ChatBot;
use App\Services\Chat\ChatMessage;
use App\Services\Chat\ChatReply;
use App\Services\Settings\SettingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Routing\Middleware\ThrottleRequests;
use Illuminate\Support\Facades\Queue;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class MitraPublicSurfaceTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    private function mitraCustomer(?string $phone = '081234567890'): Customer
    {
        $mitra = $this->mitra();
        $mitra->update(['name' => 'Pak Mitra', 'phone' => $phone]);

        $customer = Customer::factory()->create(['mitra_id' => $mitra->id, 'customer_code' => 'TT-0009-0001', 'whatsapp' => '6281234567891']);
        Invoice::factory()->create(['customer_id' => $customer->id, 'status' => InvoiceStatus::Unpaid, 'total' => 100000, 'amount_paid' => 0, 'due_date' => now()->subDay()]);

        return $customer;
    }

    private function activeGateway(): void
    {
        PaymentGateway::factory()->create(['is_active' => true, 'enabled_channels' => ['QRIS']]);
    }

    public function test_isolir_page_hides_gateway_for_mitra_customer(): void
    {
        $this->activeGateway();
        $customer = $this->mitraCustomer();

        $this->get('/isolir/'.$customer->customer_code)->assertOk()->assertInertia(fn (Assert $page) => $page
            ->where('payment.available', false)
            ->where('payment.channels', [])
            ->where('mitra.name', 'Pak Mitra')
            ->where('mitra.whatsapp_url', fn ($url) => str_starts_with($url, 'https://wa.me/6281234567890?text=') && str_contains(urldecode($url), 'TT-0009-0001')));
    }

    public function test_isolir_page_has_null_mitra_for_regular_customer(): void
    {
        $customer = Customer::factory()->create();

        $this->get('/isolir/'.$customer->customer_code)->assertInertia(fn (Assert $page) => $page->where('mitra', null));
    }

    public function test_mitra_without_phone_has_no_whatsapp_url(): void
    {
        $customer = $this->mitraCustomer(null);

        $this->get('/isolir/'.$customer->customer_code)->assertInertia(fn (Assert $page) => $page
            ->where('mitra.name', 'Pak Mitra')
            ->where('mitra.whatsapp_url', null));
    }

    public function test_isolir_pay_endpoint_refuses_mitra_customer(): void
    {
        $this->activeGateway();
        $customer = $this->mitraCustomer();
        $invoice = $customer->invoices()->first();

        $this->post('/isolir/'.$customer->customer_code.'/pay', ['invoice_number' => $invoice->invoice_number, 'channel' => 'QRIS'])
            ->assertSessionHasErrors('invoice_number');

        $this->assertSame(0, Payment::count());
    }

    /**
     * Masuk ke portal pelanggan lewat OTP WhatsApp seperti pelanggan sungguhan.
     */
    private function loginToPortal(Customer $customer): void
    {
        Queue::fake();
        $this->withoutMiddleware(ThrottleRequests::class);
        $this->post('/portal/kode', ['whatsapp' => $customer->whatsapp]);
        preg_match('/\*(\d{6})\*/', (string) WhatsappMessage::latest('id')->value('body'), $match);
        $this->post('/portal/verifikasi', ['otp' => $match[1] ?? ''])->assertRedirect('/pelanggan');
    }

    public function test_portal_dashboard_hides_gateway_for_mitra_customer(): void
    {
        $this->activeGateway();
        $customer = $this->mitraCustomer();

        $this->loginToPortal($customer);
        $response = $this->get('/pelanggan')->assertOk();

        $response->assertInertia(fn (Assert $page) => $page
            ->where('payment.available', false)
            ->where('payment.channels', [])
            ->where('mitra.name', 'Pak Mitra'));
    }

    public function test_portal_pay_endpoint_refuses_mitra_customer(): void
    {
        $this->activeGateway();
        $customer = $this->mitraCustomer();
        $invoice = $customer->invoices()->first();

        $this->loginToPortal($customer);
        $this->post('/pelanggan/bayar', ['invoice_number' => $invoice->invoice_number, 'channel' => 'QRIS'])
            ->assertSessionHasErrors('invoice_number');

        $this->assertSame(0, Payment::count());
    }

    public function test_chatbot_billing_reply_points_to_mitra_not_pay_link(): void
    {
        $customer = $this->mitraCustomer();
        (new SettingService)->set('whatsapp', 'bot_enabled', '1');

        $replies = app(ChatBot::class)->handle(new ChatMessage(ChatMessage::CHANNEL_WHATSAPP, $customer->whatsapp, '1', null));
        $text = collect($replies)->map(fn (ChatReply $reply) => $reply->text)->implode("\n");

        $this->assertStringNotContainsString('/isolir/', $text);
        $this->assertStringContainsString('Pembayaran tunai melalui Pak Mitra', $text);
        $this->assertStringContainsString('https://wa.me/6281234567890', $text);
    }

    public function test_dashboard_collection_excludes_mitra_customers_but_overdue_lists_label_them(): void
    {
        $mitraCustomer = $this->mitraCustomer();
        $mitraInvoice = $mitraCustomer->invoices()->first();
        $mitraInvoice->update(['issue_date' => now(), 'total' => 100000]);

        $own = Invoice::factory()->create(['status' => InvoiceStatus::Unpaid, 'issue_date' => now(), 'total' => 50000, 'amount_paid' => 0, 'due_date' => now()->subDays(3)]);

        $this->actingAs($this->owner())->get('/dashboard')->assertOk()->assertInertia(fn (Assert $page) => $page
            ->where('widgets.collection.billed', 50000)
            ->where('widgets.collection.invoices', 1)
            ->where('widgets.overdue.count', 2)
            ->where('widgets.overdue.items', fn ($items) => collect($items)->firstWhere('invoice_number', $mitraInvoice->invoice_number)['mitra'] === 'Pak Mitra'
                && collect($items)->firstWhere('invoice_number', $own->invoice_number)['mitra'] === null));
    }
}
