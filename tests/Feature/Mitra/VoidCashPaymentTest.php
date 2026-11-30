<?php

namespace Tests\Feature\Mitra;

use App\Enums\InvoiceStatus;
use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Models\Invoice;
use App\Models\Payment;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Spatie\Activitylog\Models\Activity;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class VoidCashPaymentTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    private function paidCash(Invoice $invoice, int $amount, PaymentMethod $method = PaymentMethod::Cash): Payment
    {
        return Payment::factory()->for($invoice)->create([
            'method' => $method,
            'amount' => $amount,
            'status' => PaymentStatus::Paid,
            'paid_at' => now(),
        ]);
    }

    public function test_owner_voids_cash_payment_and_invoice_reopens(): void
    {
        $invoice = Invoice::factory()->create(['total' => 100000, 'amount_paid' => 100000, 'status' => InvoiceStatus::Paid, 'paid_at' => now()]);
        $payment = $this->paidCash($invoice, 100000);
        $owner = $this->owner();

        $this->actingAs($owner)->post("/payments/{$payment->id}/void", ['reason' => 'Salah catat'])->assertRedirect();

        $invoice->refresh();
        $this->assertSame(PaymentStatus::Voided, $payment->refresh()->status);
        $this->assertSame(0, $invoice->amount_paid);
        $this->assertSame(InvoiceStatus::Unpaid, $invoice->status);
        $this->assertNull($invoice->paid_at);
        $this->assertDatabaseHas('activity_log', ['log_name' => 'Pembayaran', 'causer_id' => $owner->id]);
        $this->assertStringContainsString('Salah catat', (string) Activity::latest('id')->first()->properties);
    }

    public function test_partial_void_leaves_invoice_partial(): void
    {
        $invoice = Invoice::factory()->create(['total' => 100000, 'amount_paid' => 100000, 'status' => InvoiceStatus::Paid, 'paid_at' => now()]);
        $first = $this->paidCash($invoice, 50000);
        $this->paidCash($invoice, 50000);

        $this->actingAs($this->owner())->post("/payments/{$first->id}/void", ['reason' => 'Salah'])->assertRedirect();

        $invoice->refresh();
        $this->assertSame(50000, $invoice->amount_paid);
        $this->assertSame(InvoiceStatus::Partial, $invoice->status);
    }

    public function test_admin_cannot_void(): void
    {
        $invoice = Invoice::factory()->create(['total' => 100000, 'amount_paid' => 100000, 'status' => InvoiceStatus::Paid]);
        $payment = $this->paidCash($invoice, 100000);

        $this->actingAs($this->admin())->post("/payments/{$payment->id}/void", ['reason' => 'x'])->assertForbidden();
        $this->actingAs($this->admin())->getJson("/invoices/{$invoice->id}/cash-payments")->assertForbidden();
        $this->assertSame(PaymentStatus::Paid, $payment->refresh()->status);
    }

    public function test_gateway_payment_cannot_be_voided(): void
    {
        $invoice = Invoice::factory()->create(['total' => 100000, 'amount_paid' => 100000, 'status' => InvoiceStatus::Paid]);
        $payment = $this->paidCash($invoice, 100000, PaymentMethod::Gateway);

        $this->actingAs($this->owner())->post("/payments/{$payment->id}/void", ['reason' => 'x'])->assertSessionHasErrors('payment');

        $this->assertSame(PaymentStatus::Paid, $payment->refresh()->status);
        $this->assertSame(100000, $invoice->refresh()->amount_paid);
    }

    public function test_reason_is_required(): void
    {
        $invoice = Invoice::factory()->create(['total' => 100000, 'amount_paid' => 100000, 'status' => InvoiceStatus::Paid]);
        $payment = $this->paidCash($invoice, 100000);

        $this->actingAs($this->owner())->post("/payments/{$payment->id}/void", [])->assertSessionHasErrors('reason');
    }

    public function test_owner_lists_paid_cash_payments_of_invoice(): void
    {
        $invoice = Invoice::factory()->create(['total' => 100000, 'amount_paid' => 100000, 'status' => InvoiceStatus::Paid]);
        $cash = $this->paidCash($invoice, 60000);
        $this->paidCash($invoice, 40000, PaymentMethod::Gateway);

        $this->actingAs($this->owner())->getJson("/invoices/{$invoice->id}/cash-payments")
            ->assertOk()
            ->assertJsonCount(1)
            ->assertJsonPath('0.id', $cash->id)
            ->assertJsonPath('0.amount', 60000);
    }

    public function test_void_does_not_dispatch_isolation(): void
    {
        Queue::fake();
        $invoice = Invoice::factory()->create(['total' => 100000, 'amount_paid' => 100000, 'status' => InvoiceStatus::Paid, 'due_date' => now()->subDays(10)]);
        $payment = $this->paidCash($invoice, 100000);

        $this->actingAs($this->owner())->post("/payments/{$payment->id}/void", ['reason' => 'Salah'])->assertRedirect();

        Queue::assertNothingPushed();
    }
}
