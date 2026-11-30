<?php

namespace Tests\Feature\Actions\Payment;

use App\Actions\Payment\RecordCashPayment;
use App\Enums\CustomerStatus;
use App\Enums\InvoiceStatus;
use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Jobs\Network\ReopenCustomerJob;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\User;
use App\Models\WhatsappMessage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Queue;
use Illuminate\Validation\ValidationException;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\TestCase;

class RecordCashPaymentTest extends TestCase
{
    use RefreshDatabase;

    public function test_records_paid_cash_payment_received_by_cashier(): void
    {
        $cashier = User::factory()->create();
        $invoice = Invoice::factory()->create(['total' => 200000]);

        $payment = $this->app->make(RecordCashPayment::class)->handle($invoice, 200000, $cashier);

        $this->assertSame(PaymentMethod::Cash, $payment->method);
        $this->assertSame(PaymentStatus::Paid, $payment->status);
        $this->assertSame($cashier->id, $payment->received_by);
        $this->assertStringStartsWith('CASH-', $payment->merchant_ref);
        $this->assertSame(InvoiceStatus::Paid, $invoice->fresh()->status);
    }

    public function test_rejects_amount_above_outstanding_balance(): void
    {
        $invoice = Invoice::factory()->create(['total' => 200000, 'amount_paid' => 150000, 'status' => InvoiceStatus::Partial]);

        $this->expectException(ValidationException::class);

        $this->app->make(RecordCashPayment::class)->handle($invoice, 60000, User::factory()->create());
    }

    /**
     * @return array<string, array{InvoiceStatus}>
     */
    public static function closedStatuses(): array
    {
        return ['paid' => [InvoiceStatus::Paid], 'cancelled' => [InvoiceStatus::Cancelled]];
    }

    #[DataProvider('closedStatuses')]
    public function test_rejects_payment_for_closed_invoice(InvoiceStatus $status): void
    {
        $invoice = Invoice::factory()->create(['total' => 200000, 'status' => $status]);

        $this->expectException(ValidationException::class);

        $this->app->make(RecordCashPayment::class)->handle($invoice, 1000, User::factory()->create());
    }

    public function test_rereads_outstanding_under_lock_so_a_stale_invoice_cannot_be_paid_twice(): void
    {
        $cashier = User::factory()->create();
        $invoice = Invoice::factory()->create(['total' => 200000, 'amount_paid' => 0, 'status' => InvoiceStatus::Unpaid]);
        $staleCopy = Invoice::findOrFail($invoice->id);

        // Ketukan pertama melunasi invoice; ketukan kedua masih membawa salinan invoice yang dimuat sebelum lunas.
        $this->app->make(RecordCashPayment::class)->handle($invoice, 200000, $cashier);

        try {
            $this->app->make(RecordCashPayment::class)->handle($staleCopy, 200000, $cashier);
            $this->fail('Pembayaran kedua seharusnya ditolak.');
        } catch (ValidationException $exception) {
            $this->assertArrayHasKey('amount', $exception->errors());
        }

        $this->assertSame(1, Payment::count());
        $this->assertSame(200000, $invoice->fresh()->amount_paid);
    }

    public function test_receipt_and_reopen_are_dispatched_only_after_the_outer_transaction_commits(): void
    {
        Queue::fake();
        $customer = Customer::factory()->create(['status' => CustomerStatus::Isolated, 'whatsapp' => '6281234567891']);
        $invoice = Invoice::factory()->create(['customer_id' => $customer->id, 'total' => 200000, 'amount_paid' => 0, 'status' => InvoiceStatus::Unpaid, 'due_date' => now()->subDays(3)]);

        // Selama transaksi pencatatan masih terbuka, efek samping (WhatsApp lewat pacer, job buka isolir) belum boleh berjalan.
        DB::transaction(function () use ($invoice): void {
            $this->app->make(RecordCashPayment::class)->handle($invoice, 200000, User::factory()->create());

            $this->assertSame(InvoiceStatus::Paid, $invoice->fresh()->status);
            $this->assertSame(0, WhatsappMessage::count());
            Queue::assertNotPushed(ReopenCustomerJob::class);
        });

        $this->assertSame(1, WhatsappMessage::where('phone', '6281234567891')->count());
        Queue::assertPushed(ReopenCustomerJob::class);
    }

    public function test_side_effects_are_discarded_when_the_outer_transaction_rolls_back(): void
    {
        Queue::fake();
        $customer = Customer::factory()->create(['status' => CustomerStatus::Isolated, 'whatsapp' => '6281234567891']);
        $invoice = Invoice::factory()->create(['customer_id' => $customer->id, 'total' => 200000, 'amount_paid' => 0, 'status' => InvoiceStatus::Unpaid, 'due_date' => now()->subDays(3)]);

        try {
            DB::transaction(function () use ($invoice): void {
                $this->app->make(RecordCashPayment::class)->handle($invoice, 200000, User::factory()->create());

                throw new RuntimeException('batal');
            });
        } catch (RuntimeException) {
        }

        $this->assertSame(0, Payment::count());
        $this->assertSame(0, WhatsappMessage::count());
        Queue::assertNotPushed(ReopenCustomerJob::class);
    }
}
