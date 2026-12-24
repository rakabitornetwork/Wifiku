<?php

namespace Tests\Feature\Mitra;

use App\Actions\Payment\RecordCashPayment;
use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Payment;
use App\Services\Reports\ProfitLossReport;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class MitraReportTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    private function paidCash(Invoice $invoice, int $amount, ?int $mitraId = null, PaymentStatus $status = PaymentStatus::Paid): Payment
    {
        return Payment::factory()->create([
            'invoice_id' => $invoice->id,
            'method' => PaymentMethod::Cash,
            'amount' => $amount,
            'status' => $status,
            'paid_at' => now(),
            'mitra_id' => $mitraId,
        ]);
    }

    public function test_cash_payment_for_mitra_customer_is_stamped_with_mitra(): void
    {
        $mitra = $this->mitra();
        $invoice = Invoice::factory()->create([
            'customer_id' => Customer::factory()->create(['mitra_id' => $mitra->id])->id,
        ]);

        $payment = app(RecordCashPayment::class)->handle($invoice, 200000, $this->owner());

        $this->assertSame($mitra->id, $payment->mitra_id);

        $own = Invoice::factory()->create();
        $ownPayment = app(RecordCashPayment::class)->handle($own, 200000, $this->owner());
        $this->assertNull($ownPayment->mitra_id);
    }

    public function test_profit_loss_excludes_mitra_cash_but_includes_access_fee(): void
    {
        $mitra = $this->mitra();

        $this->paidCash(Invoice::factory()->create(['total' => 100000]), 100000);
        $mitraInvoice = Invoice::factory()->create([
            'total' => 150000,
            'customer_id' => Customer::factory()->create(['mitra_id' => $mitra->id])->id,
        ]);
        $this->paidCash($mitraInvoice, 150000, $mitra->id);
        $accessInvoice = Invoice::factory()->create(['customer_id' => null, 'mitra_id' => $mitra->id, 'total' => 50000]);
        $this->paidCash($accessInvoice, 50000);

        $report = app(ProfitLossReport::class)->forMonth(CarbonImmutable::now());

        $this->assertSame(100000, $report['revenue']['pppoe']);
        $this->assertSame(50000, $report['revenue']['mitra_fee']);
        $this->assertSame(150000, $report['revenue']['total']);
        $this->assertSame(150000, $report['mitra_cash']);
    }

    public function test_voided_payments_are_not_counted(): void
    {
        $mitra = $this->mitra();
        $invoice = Invoice::factory()->create([
            'customer_id' => Customer::factory()->create(['mitra_id' => $mitra->id])->id,
        ]);
        $this->paidCash($invoice, 200000, $mitra->id, PaymentStatus::Voided);
        $this->paidCash(Invoice::factory()->create(), 200000, null, PaymentStatus::Voided);

        $report = app(ProfitLossReport::class)->forMonth(CarbonImmutable::now());

        $this->assertSame(0, $report['revenue']['pppoe']);
        $this->assertSame(0, $report['mitra_cash']);
    }
}
