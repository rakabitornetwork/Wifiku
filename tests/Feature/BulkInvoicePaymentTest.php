<?php

namespace Tests\Feature;

use App\Enums\InvoiceStatus;
use App\Enums\PaymentMethod;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\Router;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class BulkInvoicePaymentTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    public function test_selected_invoices_are_paid_in_full_by_cash(): void
    {
        $invoices = Invoice::factory()->count(3)->create(['total' => 150000, 'amount_paid' => 0]);

        $this->actingAs($this->admin())
            ->post('/invoices/bulk-payments', ['ids' => $invoices->pluck('id')->all(), 'method' => 'cash'])
            ->assertRedirect();

        foreach ($invoices as $invoice) {
            $invoice->refresh();
            $this->assertSame(InvoiceStatus::Paid, $invoice->status);
            $this->assertSame(150000, $invoice->amount_paid);
        }

        $this->assertSame(3, Payment::where('method', PaymentMethod::Cash)->count());
    }

    public function test_transfer_keeps_the_bank_note_and_partial_invoices_are_paid_for_their_remainder(): void
    {
        $partial = Invoice::factory()->create(['total' => 200000, 'amount_paid' => 50000, 'status' => InvoiceStatus::Partial]);

        $this->actingAs($this->admin())
            ->post('/invoices/bulk-payments', ['ids' => [$partial->id], 'method' => 'transfer', 'channel' => 'BCA a.n. Budi'])
            ->assertRedirect();

        $payment = Payment::where('invoice_id', $partial->id)->firstOrFail();
        $this->assertSame(PaymentMethod::Transfer, $payment->method);
        $this->assertSame('BCA a.n. Budi', $payment->channel);
        $this->assertSame(150000, $payment->amount);
        $this->assertSame(InvoiceStatus::Paid, $partial->fresh()->status);
    }

    public function test_paid_and_cancelled_invoices_are_skipped_without_blocking_the_rest(): void
    {
        $unpaid = Invoice::factory()->create(['total' => 100000, 'amount_paid' => 0]);
        $paid = Invoice::factory()->create(['total' => 100000, 'amount_paid' => 100000, 'status' => InvoiceStatus::Paid]);
        $cancelled = Invoice::factory()->create(['status' => InvoiceStatus::Cancelled]);

        $this->actingAs($this->admin())
            ->post('/invoices/bulk-payments', ['ids' => [$paid->id, $cancelled->id, $unpaid->id, 99999], 'method' => 'cash'])
            ->assertRedirect();

        $this->assertSame(InvoiceStatus::Paid, $unpaid->fresh()->status);
        $this->assertSame(1, Payment::count());
        $this->assertSame(InvoiceStatus::Cancelled, $cancelled->fresh()->status);
    }

    public function test_the_request_is_validated_and_limited(): void
    {
        $admin = $this->admin();

        $this->actingAs($admin)->post('/invoices/bulk-payments', ['ids' => [], 'method' => 'cash'])->assertSessionHasErrors('ids');
        $this->actingAs($admin)->post('/invoices/bulk-payments', ['ids' => [1], 'method' => 'qris'])->assertSessionHasErrors('method');
        $this->actingAs($admin)->post('/invoices/bulk-payments', ['ids' => range(1, 201), 'method' => 'cash'])->assertSessionHasErrors('ids');
    }

    public function test_users_without_collect_permission_are_forbidden(): void
    {
        $invoice = Invoice::factory()->create();

        $this->actingAs($this->userWithRole('Teknisi'))
            ->post('/invoices/bulk-payments', ['ids' => [$invoice->id], 'method' => 'cash'])
            ->assertForbidden();
    }

    public function test_payable_ids_follow_the_router_status_and_search_filters(): void
    {
        $desaA = Router::factory()->create();
        $desaB = Router::factory()->create();
        $inA = Invoice::factory()->for(Customer::factory()->create(['router_id' => $desaA->id]))->create(['total' => 100000, 'amount_paid' => 0]);
        $inB = Invoice::factory()->for(Customer::factory()->create(['router_id' => $desaB->id]))->create();
        $paidInA = Invoice::factory()->for(Customer::factory()->create(['router_id' => $desaA->id]))->create(['status' => InvoiceStatus::Paid, 'amount_paid' => 200000]);

        $response = $this->actingAs($this->admin())->getJson("/invoices/payable-ids?router={$desaA->id}")->assertOk();

        $this->assertSame([$inA->id], collect($response->json('items'))->pluck('id')->all());
        $this->assertSame(1, $response->json('total'));
        $this->assertSame(100000, $response->json('items.0.remaining'));
        $this->assertNotContains($paidInA->id, collect($response->json('items'))->pluck('id')->all());
        $this->assertNotContains($inB->id, collect($response->json('items'))->pluck('id')->all());
    }

    public function test_the_invoice_list_can_be_filtered_by_router(): void
    {
        $desaA = Router::factory()->create();
        $inA = Invoice::factory()->for(Customer::factory()->create(['router_id' => $desaA->id]))->create();
        Invoice::factory()->create();

        $this->actingAs($this->admin())->get("/invoices?router={$desaA->id}")
            ->assertInertia(fn ($page) => $page
                ->component('Invoices/Index')
                ->has('invoices.data', 1)
                ->where('invoices.data.0.id', $inA->id)
                ->where('filters.router', (string) $desaA->id)
                ->has('routers'));
    }
}
