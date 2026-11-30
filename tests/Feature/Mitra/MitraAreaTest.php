<?php

namespace Tests\Feature\Mitra;

use App\Enums\CustomerStatus;
use App\Enums\InvoiceStatus;
use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Jobs\Network\ReopenCustomerJob;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\User;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class MitraAreaTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    private function customerOf(User $mitra, array $attributes = []): Customer
    {
        return Customer::factory()->create(['mitra_id' => $mitra->id, ...$attributes]);
    }

    private function invoiceFor(Customer $customer, array $attributes = []): Invoice
    {
        return Invoice::factory()->create([
            'customer_id' => $customer->id,
            'due_date' => CarbonImmutable::today()->subDays(3)->toDateString(),
            ...$attributes,
        ]);
    }

    public function test_customer_list_shows_only_own_customers(): void
    {
        $mitra = $this->mitra();
        $own = $this->customerOf($mitra);
        $this->invoiceFor($own);
        $this->customerOf($this->mitra());
        Customer::factory()->create();

        $this->actingAs($mitra)->get('/mitra')
            ->assertInertia(fn (Assert $page) => $page
                ->component('Mitra/Customers')
                ->has('customers.data', 1)
                ->where('customers.data.0.customer_code', $own->customer_code)
                ->where('customers.data.0.outstanding_total', 200000)
                ->has('customers.data.0.open_invoices', 1));
    }

    public function test_customer_list_can_be_searched(): void
    {
        $mitra = $this->mitra();
        $this->customerOf($mitra, ['name' => 'Budi Santoso']);
        $this->customerOf($mitra, ['name' => 'Citra Dewi']);

        $this->actingAs($mitra)->get('/mitra?search=Citra')
            ->assertInertia(fn (Assert $page) => $page->has('customers.data', 1)->where('customers.data.0.name', 'Citra Dewi'));
    }

    public function test_mitra_records_cash_and_isolated_customer_is_reopened(): void
    {
        Queue::fake();
        $mitra = $this->mitra();
        $customer = $this->customerOf($mitra, ['status' => CustomerStatus::Isolated]);
        $invoice = $this->invoiceFor($customer);

        $this->actingAs($mitra)->post("/mitra/tagihan/{$invoice->id}/bayar-tunai", ['amount' => 200000])->assertRedirect();

        $this->assertSame(InvoiceStatus::Paid, $invoice->refresh()->status);
        $payment = Payment::sole();
        $this->assertSame($mitra->id, $payment->mitra_id);
        $this->assertSame($mitra->id, $payment->received_by);
        Queue::assertPushed(ReopenCustomerJob::class);
    }

    public function test_cash_on_other_mitras_invoice_returns_404(): void
    {
        $invoice = $this->invoiceFor($this->customerOf($this->mitra()));

        $this->actingAs($this->mitra())->post("/mitra/tagihan/{$invoice->id}/bayar-tunai", ['amount' => 1000])->assertNotFound();
        $this->assertSame(0, Payment::count());
    }

    public function test_cash_on_non_mitra_customer_invoice_returns_404(): void
    {
        $invoice = $this->invoiceFor(Customer::factory()->create());

        $this->actingAs($this->mitra())->post("/mitra/tagihan/{$invoice->id}/bayar-tunai", ['amount' => 1000])->assertNotFound();
    }

    public function test_invalid_amount_on_other_mitras_invoice_still_returns_404(): void
    {
        $invoice = $this->invoiceFor($this->customerOf($this->mitra()));

        $this->actingAs($this->mitra())->post("/mitra/tagihan/{$invoice->id}/bayar-tunai", ['amount' => 0])->assertNotFound();
        $this->actingAs($this->mitra())->post("/mitra/tagihan/{$invoice->id}/bayar-tunai", [])->assertNotFound();
    }

    public function test_second_cash_payment_beyond_outstanding_is_rejected(): void
    {
        Queue::fake();
        $mitra = $this->mitra();
        $invoice = $this->invoiceFor($this->customerOf($mitra));

        $this->actingAs($mitra)->post("/mitra/tagihan/{$invoice->id}/bayar-tunai", ['amount' => 200000])->assertSessionDoesntHaveErrors();
        $this->actingAs($mitra)->post("/mitra/tagihan/{$invoice->id}/bayar-tunai", ['amount' => 200000])->assertSessionHasErrors('amount');

        $this->assertSame(1, Payment::count());
    }

    public function test_cash_amount_is_validated(): void
    {
        $mitra = $this->mitra();
        $invoice = $this->invoiceFor($this->customerOf($mitra));

        $this->actingAs($mitra)->post("/mitra/tagihan/{$invoice->id}/bayar-tunai", ['amount' => 0])->assertSessionHasErrors('amount');
        $this->actingAs($mitra)->post("/mitra/tagihan/{$invoice->id}/bayar-tunai", [])->assertSessionHasErrors('amount');
    }

    public function test_lapsed_mitra_cannot_record_cash(): void
    {
        $mitra = $this->mitra(100000, '-1 day');
        $invoice = $this->invoiceFor($this->customerOf($mitra));

        $this->actingAs($mitra)->post("/mitra/tagihan/{$invoice->id}/bayar-tunai", ['amount' => 1000])->assertRedirect('/mitra/tagihan-akses');
        $this->assertSame(0, Payment::count());
    }

    public function test_recap_sums_only_own_paid_payments_in_month(): void
    {
        $mitra = $this->mitra();
        $other = $this->mitra();
        $invoice = $this->invoiceFor($this->customerOf($mitra));
        $month = CarbonImmutable::parse('2026-05-15 10:00:00');

        $make = fn (User $owner, int $amount, CarbonImmutable $paidAt, PaymentStatus $status = PaymentStatus::Paid) => Payment::factory()->create([
            'invoice_id' => $invoice->id,
            'customer_id' => $invoice->customer_id,
            'method' => PaymentMethod::Cash,
            'amount' => $amount,
            'status' => $status,
            'paid_at' => $paidAt,
            'mitra_id' => $owner->id,
            'received_by' => $owner->id,
        ]);

        $make($mitra, 50000, $month);
        $make($mitra, 25000, $month->addDays(10));
        $make($mitra, 99000, $month->addMonth());
        $make($mitra, 77000, $month, PaymentStatus::Pending);
        $make($other, 11000, $month);

        $this->actingAs($mitra)->get('/mitra/rekap?bulan=2026-05')
            ->assertInertia(fn (Assert $page) => $page
                ->component('Mitra/Recap')
                ->where('month', '2026-05')
                ->where('total', 75000)
                ->has('payments', 2));
    }

    public function test_billing_page_lists_own_access_invoices(): void
    {
        $mitra = $this->mitra(100000, '-1 day');
        Invoice::factory()->create(['customer_id' => null, 'mitra_id' => $mitra->id, 'total' => 100000]);
        Invoice::factory()->create(['customer_id' => null, 'mitra_id' => $this->mitra()->id, 'total' => 100000]);

        $this->actingAs($mitra)->get('/mitra/tagihan-akses')
            ->assertInertia(fn (Assert $page) => $page
                ->component('Mitra/Billing')
                ->where('is_active_access', false)
                ->where('monthly_fee', 100000)
                ->has('invoices.data', 1)
                ->has('payment.channels'));
    }

    public function test_billing_pay_for_other_mitras_invoice_returns_404(): void
    {
        $invoice = Invoice::factory()->create(['customer_id' => null, 'mitra_id' => $this->mitra()->id, 'total' => 100000]);

        $this->actingAs($this->mitra())->post("/mitra/tagihan-akses/{$invoice->id}/bayar", ['channel' => 'QRIS'])->assertNotFound();
    }

    public function test_lapsed_mitra_can_reach_billing_pay(): void
    {
        $mitra = $this->mitra(100000, '-1 day');
        $invoice = Invoice::factory()->create(['customer_id' => null, 'mitra_id' => $mitra->id, 'total' => 100000]);

        $this->actingAs($mitra)->from('/mitra/rekap')
            ->post("/mitra/tagihan-akses/{$invoice->id}/bayar", ['channel' => 'QRIS'])
            ->assertRedirect('/mitra/rekap');
    }

    public function test_billing_pay_requires_channel(): void
    {
        $mitra = $this->mitra();
        $invoice = Invoice::factory()->create(['customer_id' => null, 'mitra_id' => $mitra->id, 'total' => 100000]);

        $this->actingAs($mitra)->post("/mitra/tagihan-akses/{$invoice->id}/bayar", [])->assertSessionHasErrors('channel');
    }
}
