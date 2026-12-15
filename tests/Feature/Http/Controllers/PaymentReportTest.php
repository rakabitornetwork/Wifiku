<?php

namespace Tests\Feature\Http\Controllers;

use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Payment;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class PaymentReportTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    public function test_lists_only_paid_payments_of_the_requested_month(): void
    {
        $this->payment('Budi', ['amount' => 150000, 'paid_at' => '2026-03-01 00:00:00']);
        $this->payment('Sari', ['amount' => 200000, 'paid_at' => '2026-03-31 23:59:59', 'method' => PaymentMethod::Transfer]);
        $this->payment('Void', ['status' => PaymentStatus::Voided, 'paid_at' => '2026-03-10']);
        $this->payment('Pending', ['status' => PaymentStatus::Pending, 'paid_at' => null]);
        $this->payment('April', ['paid_at' => '2026-04-01 00:00:00']);

        $this->actingAs($this->admin())->get('/reports/payments?month=2026-03')->assertInertia(
            fn (Assert $page) => $page->component('Reports/Payments')
                ->where('month', '2026-03')
                ->has('payments.data', 2)
                ->where('payments.data.0.payer', 'Sari')
                ->where('payments.data.1.payer', 'Budi')
                ->where('summary.total', 350000)
                ->where('summary.payers', 2)
                ->where('summary.by_method.cash', 150000)
                ->where('summary.by_method.transfer', 200000)
                ->where('summary.mitra_cash', 0),
        );
    }

    public function test_filters_by_method_router_and_search(): void
    {
        $budi = $this->payment('Budi', ['paid_at' => '2026-03-05']);
        $this->payment('Sari', ['paid_at' => '2026-03-06', 'method' => PaymentMethod::Transfer]);
        $admin = $this->admin();

        foreach (['method=cash', 'router='.$budi->invoice->customer->router_id, 'search=Bud', 'search='.urlencode($budi->invoice->invoice_number)] as $filter) {
            $this->actingAs($admin)->get('/reports/payments?month=2026-03&'.$filter)->assertInertia(
                fn (Assert $page) => $page->has('payments.data', 1)->where('payments.data.0.payer', 'Budi')->where('summary.total', 200000),
            );
        }
    }

    public function test_filters_by_receiving_admin_and_lists_receivers(): void
    {
        $admin = $this->admin();
        $cashier = $this->admin();
        $budi = $this->payment('Budi', ['paid_at' => '2026-03-05', 'received_by' => $cashier->id]);
        $this->payment('Sari', ['paid_at' => '2026-03-06', 'received_by' => $admin->id]);

        $this->actingAs($admin)->get('/reports/payments?month=2026-03&receiver='.$cashier->id)->assertInertia(
            fn (Assert $page) => $page->has('payments.data', 1)
                ->where('payments.data.0.payer', 'Budi')
                ->where('summary.total', $budi->amount)
                ->has('receivers', 2)
                ->where('filters.receiver', (string) $cashier->id),
        );
    }

    public function test_same_customer_paying_twice_counts_once(): void
    {
        $first = $this->payment('Budi', ['paid_at' => '2026-03-05', 'amount' => 50000]);
        Payment::factory()->create(['invoice_id' => $first->invoice_id, 'status' => PaymentStatus::Paid, 'paid_at' => '2026-03-06', 'amount' => 70000]);

        $this->actingAs($this->admin())->get('/reports/payments?month=2026-03')->assertInertia(
            fn (Assert $page) => $page->where('summary.payers', 1)->where('summary.total', 120000),
        );
    }

    public function test_print_preview_contains_every_payment_without_pagination(): void
    {
        foreach (range(1, 20) as $number) {
            $this->payment("Pelanggan {$number}", ['paid_at' => '2026-03-05']);
        }

        $this->actingAs($this->admin())->get('/reports/payments/print?month=2026-03')->assertInertia(
            fn (Assert $page) => $page->component('Print/Payments')->has('payments', 20)->where('summary.total', 4000000)->has('company.name'),
        );
    }

    public function test_technician_cannot_open_the_report(): void
    {
        $this->actingAs($this->userWithRole('Teknisi'))->get('/reports/payments')->assertForbidden();
        $this->actingAs($this->userWithRole('Teknisi'))->get('/reports/payments/print')->assertForbidden();
    }

    /**
     * @param  array<string, mixed>  $attributes
     */
    private function payment(string $name, array $attributes): Payment
    {
        $invoice = Invoice::factory()->create(['customer_id' => Customer::factory()->create(['name' => $name])]);

        return Payment::factory()->create(['invoice_id' => $invoice->id, 'status' => PaymentStatus::Paid, ...$attributes]);
    }
}
