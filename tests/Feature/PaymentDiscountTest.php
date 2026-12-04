<?php

namespace Tests\Feature;

use App\Enums\InvoiceStatus;
use App\Models\Invoice;
use App\Models\Payment;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class PaymentDiscountTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    public function test_a_percent_discount_is_applied_before_the_payment_and_logged_with_its_reason(): void
    {
        $invoice = Invoice::factory()->create(['subtotal' => 200000, 'tax' => 0, 'total' => 200000]);

        $this->actingAs($this->admin())
            ->post("/invoices/{$invoice->id}/payments", ['amount' => 170000, 'method' => 'cash', 'discount_type' => 'percent', 'discount_value' => 15, 'discount_reason' => 'Gangguan 3 hari'])
            ->assertRedirect()->assertSessionHasNoErrors();

        $invoice->refresh();
        $this->assertSame(30000, $invoice->discount);
        $this->assertSame(170000, $invoice->total);
        $this->assertSame(InvoiceStatus::Paid, $invoice->status);
        $this->assertDatabaseHas('activity_log', ['log_name' => 'Invoice', 'description' => "Diskon Rp 30.000 ditetapkan untuk {$invoice->invoice_number} (Gangguan 3 hari)"]);
    }

    public function test_a_days_discount_uses_the_invoice_daily_rate(): void
    {
        $invoice = Invoice::factory()->create(['period_start' => '2026-11-01', 'period_end' => '2026-11-30', 'subtotal' => 150000, 'tax' => 0, 'total' => 150000]);

        $this->actingAs($this->admin())
            ->post("/invoices/{$invoice->id}/payments", ['amount' => 140000, 'method' => 'cash', 'discount_type' => 'days', 'discount_value' => 2, 'discount_reason' => 'Gangguan 2 hari'])
            ->assertRedirect()->assertSessionHasNoErrors();

        $invoice->refresh();
        $this->assertSame(10000, $invoice->discount, '150000 / 30 hari x 2 hari');
        $this->assertSame(140000, $invoice->total);
        $this->assertSame(InvoiceStatus::Paid, $invoice->status);
    }

    public function test_a_days_discount_covering_the_whole_period_is_rejected(): void
    {
        $invoice = Invoice::factory()->create(['period_start' => '2026-11-01', 'period_end' => '2026-11-30', 'subtotal' => 150000, 'tax' => 0, 'total' => 150000]);

        $this->actingAs($this->admin())
            ->post("/invoices/{$invoice->id}/payments", ['amount' => 1, 'method' => 'cash', 'discount_type' => 'days', 'discount_value' => 30])
            ->assertSessionHasErrors('discount_value');

        $this->assertSame(0, $invoice->fresh()->discount);
    }

    public function test_a_nominal_discount_keeps_tax_and_a_blank_discount_changes_nothing(): void
    {
        $invoice = Invoice::factory()->create(['subtotal' => 200000, 'tax' => 22000, 'discount' => 10000, 'total' => 212000]);

        $this->actingAs($this->admin())
            ->post("/invoices/{$invoice->id}/payments", ['amount' => 12000, 'method' => 'cash', 'discount_type' => 'amount', 'discount_value' => ''])
            ->assertRedirect()->assertSessionHasNoErrors();

        $this->assertSame(10000, $invoice->fresh()->discount, 'diskon kosong tidak mengubah diskon yang ada');

        $this->actingAs($this->admin())
            ->post("/invoices/{$invoice->id}/payments", ['amount' => 50000, 'method' => 'transfer', 'discount_type' => 'amount', 'discount_value' => 50000])
            ->assertRedirect()->assertSessionHasNoErrors();

        $invoice->refresh();
        $this->assertSame(50000, $invoice->discount, 'diskon menggantikan, bukan menumpuk');
        $this->assertSame(172000, $invoice->total);
    }

    public function test_the_discount_cannot_zero_out_the_remaining_bill(): void
    {
        $invoice = Invoice::factory()->create(['subtotal' => 200000, 'total' => 200000, 'amount_paid' => 50000, 'status' => InvoiceStatus::Partial]);

        $this->actingAs($this->admin())
            ->post("/invoices/{$invoice->id}/payments", ['amount' => 1, 'method' => 'cash', 'discount_type' => 'amount', 'discount_value' => 150000])
            ->assertSessionHasErrors('discount_value');

        $this->assertSame(0, $invoice->fresh()->discount);
        $this->assertSame(0, Payment::count());
    }

    public function test_a_rejected_payment_rolls_the_discount_back(): void
    {
        $invoice = Invoice::factory()->create(['subtotal' => 200000, 'total' => 200000]);

        $this->actingAs($this->admin())
            ->post("/invoices/{$invoice->id}/payments", ['amount' => 200000, 'method' => 'cash', 'discount_type' => 'amount', 'discount_value' => 50000])
            ->assertSessionHasErrors('amount');

        $invoice->refresh();
        $this->assertSame(0, $invoice->discount);
        $this->assertSame(200000, $invoice->total);
        $this->assertSame(0, Payment::count());
    }

    public function test_the_discount_input_is_validated(): void
    {
        $invoice = Invoice::factory()->create();
        $admin = $this->admin();
        $base = ['amount' => 1000, 'method' => 'cash'];

        $this->actingAs($admin)->post("/invoices/{$invoice->id}/payments", $base + ['discount_type' => 'percent', 'discount_value' => 100])->assertSessionHasErrors('discount_value');
        $this->actingAs($admin)->post("/invoices/{$invoice->id}/payments", $base + ['discount_type' => 'amount', 'discount_value' => -5])->assertSessionHasErrors('discount_value');
        $this->actingAs($admin)->post("/invoices/{$invoice->id}/payments", $base + ['discount_type' => 'bonus', 'discount_value' => 5])->assertSessionHasErrors('discount_type');
        $this->actingAs($admin)->post("/invoices/{$invoice->id}/payments", $base + ['discount_value' => 5])->assertSessionHasErrors('discount_type');
        $this->assertSame(0, Payment::count());
    }

    public function test_a_bulk_payment_applies_the_same_discount_to_each_invoice_and_skips_those_that_do_not_qualify(): void
    {
        $a = Invoice::factory()->create(['subtotal' => 100000, 'total' => 100000]);
        $b = Invoice::factory()->create(['subtotal' => 300000, 'total' => 300000]);
        $paid = Invoice::factory()->create(['status' => InvoiceStatus::Paid, 'amount_paid' => 200000]);
        $tooSmall = Invoice::factory()->create(['subtotal' => 5000, 'total' => 5000]);

        $this->actingAs($this->admin())
            ->post('/invoices/bulk-payments', ['ids' => [$a->id, $b->id, $paid->id, $tooSmall->id], 'method' => 'cash', 'discount_type' => 'amount', 'discount_value' => 10000, 'discount_reason' => 'Promo'])
            ->assertRedirect();

        $this->assertSame(90000, $a->fresh()->amount_paid);
        $this->assertSame(InvoiceStatus::Paid, $a->fresh()->status);
        $this->assertSame(290000, $b->fresh()->amount_paid);
        $this->assertSame(0, $tooSmall->fresh()->discount, 'diskon dibatalkan untuk invoice yang gagal dibayar');
        $this->assertSame(0, $tooSmall->fresh()->amount_paid);
        $this->assertSame(2, Payment::count());
    }

    public function test_a_bulk_percent_discount_works(): void
    {
        $invoice = Invoice::factory()->create(['subtotal' => 200000, 'total' => 200000]);

        $this->actingAs($this->admin())
            ->post('/invoices/bulk-payments', ['ids' => [$invoice->id], 'method' => 'transfer', 'channel' => 'BCA', 'discount_type' => 'percent', 'discount_value' => 10])
            ->assertRedirect();

        $this->assertSame(180000, $invoice->fresh()->amount_paid);
    }
}
