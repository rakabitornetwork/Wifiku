<?php

namespace Tests\Feature;

use App\Enums\InvoiceStatus;
use App\Models\Invoice;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class InvoiceDiscountTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    public function test_a_percent_discount_is_taken_from_the_subtotal_and_logged_with_its_reason(): void
    {
        $invoice = Invoice::factory()->create(['subtotal' => 200000, 'tax' => 0, 'total' => 200000]);

        $this->actingAs($this->admin())
            ->post("/invoices/{$invoice->id}/discount", ['type' => 'percent', 'value' => 15, 'reason' => 'Gangguan 3 hari'])
            ->assertRedirect();

        $invoice->refresh();
        $this->assertSame(30000, $invoice->discount);
        $this->assertSame(170000, $invoice->total);
        $this->assertDatabaseHas('activity_log', ['log_name' => 'Invoice', 'description' => "Diskon Rp 30.000 ditetapkan untuk {$invoice->invoice_number} (Gangguan 3 hari)"]);
    }

    public function test_a_nominal_discount_keeps_tax_and_replaces_the_previous_discount(): void
    {
        $invoice = Invoice::factory()->create(['subtotal' => 200000, 'tax' => 22000, 'total' => 222000]);
        $admin = $this->admin();

        $this->actingAs($admin)->post("/invoices/{$invoice->id}/discount", ['type' => 'amount', 'value' => 50000])->assertRedirect();
        $this->assertSame(172000, $invoice->fresh()->total);

        $this->actingAs($admin)->post("/invoices/{$invoice->id}/discount", ['type' => 'amount', 'value' => 20000])->assertRedirect();
        $this->assertSame(20000, $invoice->fresh()->discount);
        $this->assertSame(202000, $invoice->fresh()->total);

        $this->actingAs($admin)->post("/invoices/{$invoice->id}/discount", ['type' => 'amount', 'value' => 0])->assertRedirect();
        $this->assertSame(222000, $invoice->fresh()->total);
    }

    public function test_the_discount_cannot_zero_out_the_remaining_bill(): void
    {
        $invoice = Invoice::factory()->create(['subtotal' => 200000, 'total' => 200000, 'amount_paid' => 50000, 'status' => InvoiceStatus::Partial]);
        $admin = $this->admin();

        $this->actingAs($admin)->post("/invoices/{$invoice->id}/discount", ['type' => 'amount', 'value' => 150000])->assertSessionHasErrors('value');
        $this->actingAs($admin)->post("/invoices/{$invoice->id}/discount", ['type' => 'amount', 'value' => 149999])->assertRedirect()->assertSessionHasNoErrors();

        $this->assertSame(50001, $invoice->fresh()->total);
        $this->assertSame(InvoiceStatus::Partial, $invoice->fresh()->status);
    }

    public function test_paid_and_cancelled_invoices_cannot_get_a_discount(): void
    {
        $paid = Invoice::factory()->create(['status' => InvoiceStatus::Paid, 'amount_paid' => 200000]);
        $cancelled = Invoice::factory()->create(['status' => InvoiceStatus::Cancelled]);
        $admin = $this->admin();

        $this->actingAs($admin)->post("/invoices/{$paid->id}/discount", ['type' => 'amount', 'value' => 1000])->assertSessionHasErrors('value');
        $this->actingAs($admin)->post("/invoices/{$cancelled->id}/discount", ['type' => 'percent', 'value' => 10])->assertSessionHasErrors('value');
        $this->assertSame(0, $paid->fresh()->discount);
    }

    public function test_the_input_is_validated(): void
    {
        $invoice = Invoice::factory()->create();
        $admin = $this->admin();

        $this->actingAs($admin)->post("/invoices/{$invoice->id}/discount", ['type' => 'percent', 'value' => 100])->assertSessionHasErrors('value');
        $this->actingAs($admin)->post("/invoices/{$invoice->id}/discount", ['type' => 'amount', 'value' => -5])->assertSessionHasErrors('value');
        $this->actingAs($admin)->post("/invoices/{$invoice->id}/discount", ['type' => 'bonus', 'value' => 5])->assertSessionHasErrors('type');
    }

    public function test_a_bulk_discount_skips_invoices_that_do_not_qualify(): void
    {
        $a = Invoice::factory()->create(['subtotal' => 100000, 'total' => 100000]);
        $b = Invoice::factory()->create(['subtotal' => 300000, 'total' => 300000]);
        $paid = Invoice::factory()->create(['status' => InvoiceStatus::Paid, 'amount_paid' => 200000]);

        $this->actingAs($this->admin())
            ->post('/invoices/bulk-discount', ['ids' => [$a->id, $b->id, $paid->id], 'type' => 'percent', 'value' => 10, 'reason' => 'Promo'])
            ->assertRedirect();

        $this->assertSame(90000, $a->fresh()->total);
        $this->assertSame(270000, $b->fresh()->total);
        $this->assertSame(0, $paid->fresh()->discount);
    }

    public function test_a_discounted_invoice_is_paid_off_for_its_new_total(): void
    {
        $invoice = Invoice::factory()->create(['subtotal' => 200000, 'total' => 200000]);
        $admin = $this->admin();

        $this->actingAs($admin)->post("/invoices/{$invoice->id}/discount", ['type' => 'amount', 'value' => 50000]);
        $this->actingAs($admin)->post('/invoices/bulk-payments', ['ids' => [$invoice->id], 'method' => 'cash']);

        $invoice->refresh();
        $this->assertSame(InvoiceStatus::Paid, $invoice->status);
        $this->assertSame(150000, $invoice->amount_paid);
    }

    public function test_users_without_collect_permission_are_forbidden(): void
    {
        $invoice = Invoice::factory()->create();

        $this->actingAs($this->userWithRole('Teknisi'))->post("/invoices/{$invoice->id}/discount", ['type' => 'amount', 'value' => 1000])->assertForbidden();
        $this->actingAs($this->userWithRole('Teknisi'))->post('/invoices/bulk-discount', ['ids' => [$invoice->id], 'type' => 'amount', 'value' => 1000])->assertForbidden();
    }
}
