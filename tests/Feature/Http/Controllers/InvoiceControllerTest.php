<?php

namespace Tests\Feature\Http\Controllers;

use App\Enums\InvoiceStatus;
use App\Jobs\Billing\GenerateMonthlyInvoicesJob;
use App\Models\Customer;
use App\Models\Invoice;
use App\Services\Settings\SettingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class InvoiceControllerTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    public function test_lists_invoices_filtered_by_status_and_customer(): void
    {
        $customer = Customer::factory()->create(['name' => 'Budi Santoso']);
        Invoice::factory()->for($customer)->create(['status' => InvoiceStatus::Unpaid]);
        Invoice::factory()->for($customer)->create(['period_start' => '2026-09-01', 'status' => InvoiceStatus::Paid]);
        Invoice::factory()->for(Customer::factory()->create(['name' => 'Siti Rahayu']))->create(['status' => InvoiceStatus::Unpaid]);

        $this->actingAs($this->admin())->get('/invoices?status=unpaid&search=Budi')->assertInertia(
            fn (Assert $page) => $page->component('Invoices/Index')->has('invoices.data', 1)->where('invoices.data.0.customer.name', 'Budi Santoso'),
        );
    }

    public function test_prints_invoice_with_items_and_payment_history(): void
    {
        $customer = Customer::factory()->create(['name' => 'Budi Santoso']);
        $invoice = Invoice::factory()->for($customer)->create(['total' => 200000, 'subtotal' => 200000]);
        $invoice->items()->create(['type' => 'package', 'description' => 'Paket 10 Mbps', 'quantity' => 1, 'unit_price' => 200000, 'amount' => 200000]);

        $this->actingAs($this->admin())->post("/invoices/{$invoice->id}/payments", ['amount' => 50000])->assertSessionDoesntHaveErrors();

        $this->actingAs($this->admin())->get("/invoices/{$invoice->id}/print")->assertInertia(
            fn (Assert $page) => $page->component('Print/Invoice')
                ->has('documents', 1)
                ->where('documents.0.invoice.invoice_number', $invoice->invoice_number)
                ->has('documents.0.invoice.items', 1)
                ->has('documents.0.invoice.payments', 1)
                ->where('documents.0.invoice.amount_paid', 50000)
                ->where('documents.0.billTo.name', 'Budi Santoso')
                ->where('documents.0.payUrl', url("/isolir/{$customer->customer_code}")),
        );
    }

    public function test_prints_many_invoices_at_once(): void
    {
        $first = Invoice::factory()->create();
        $second = Invoice::factory()->create();
        Invoice::factory()->create();

        $this->actingAs($this->admin())->get('/invoices/print?ids[]='.$first->id.'&ids[]='.$second->id)->assertInertia(
            fn (Assert $page) => $page->component('Print/Invoice')->has('documents', 2)->where('documents.0.invoice.id', $first->id)->where('documents.1.invoice.id', $second->id),
        );

        $this->actingAs($this->admin())->get('/invoices/print')->assertSessionHasErrors('ids');
    }

    public function test_print_page_parses_bank_accounts_setting(): void
    {
        app(SettingService::class)->set('company', 'bank_accounts', "BCA | 1234567890 | Wifi Teslatech\n\nBRI|9876|\nrusak tanpa nomor");

        $this->actingAs($this->admin())->get('/invoices/'.Invoice::factory()->create()->id.'/print')->assertInertia(
            fn (Assert $page) => $page->has('company.bank_accounts', 2)
                ->where('company.bank_accounts.0', ['bank' => 'BCA', 'number' => '1234567890', 'holder' => 'Wifi Teslatech'])
                ->where('company.bank_accounts.1', ['bank' => 'BRI', 'number' => '9876', 'holder' => null]),
        );
    }

    public function test_guest_cannot_print_invoice(): void
    {
        $this->get('/invoices/'.Invoice::factory()->create()->id.'/print')->assertRedirect('/login');
    }

    public function test_cashier_records_cash_payment(): void
    {
        $admin = $this->admin();
        $invoice = Invoice::factory()->create(['total' => 200000]);

        $this->actingAs($admin)->post("/invoices/{$invoice->id}/payments", ['amount' => 200000])->assertSessionDoesntHaveErrors();

        $this->assertSame(InvoiceStatus::Paid, $invoice->fresh()->status);
        $this->assertSame($admin->id, $invoice->payments()->sole()->received_by);
    }

    public function test_cash_payment_above_outstanding_is_rejected(): void
    {
        $invoice = Invoice::factory()->create(['total' => 200000]);

        $this->actingAs($this->admin())->post("/invoices/{$invoice->id}/payments", ['amount' => 250000])->assertSessionHasErrors('amount');
    }

    public function test_technician_cannot_record_payments_or_generate_invoices(): void
    {
        $technician = $this->userWithRole('Teknisi');
        $invoice = Invoice::factory()->create();

        $this->actingAs($technician)->post("/invoices/{$invoice->id}/payments", ['amount' => 1000])->assertForbidden();
        $this->actingAs($technician)->post('/invoices/generate')->assertForbidden();
    }

    public function test_generate_button_queues_the_daily_generator(): void
    {
        Queue::fake();

        $this->actingAs($this->admin())->post('/invoices/generate')->assertRedirect();

        Queue::assertPushed(GenerateMonthlyInvoicesJob::class);
    }
}
