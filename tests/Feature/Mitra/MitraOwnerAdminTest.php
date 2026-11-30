<?php

namespace Tests\Feature\Mitra;

use App\Actions\Customer\AssignCustomerMitra;
use App\Actions\Payment\ApplyPayment;
use App\Enums\InvoiceStatus;
use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Illuminate\Validation\ValidationException;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class MitraOwnerAdminTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    /**
     * @return array<string, mixed>
     */
    private function userPayload(array $overrides = []): array
    {
        return [
            'name' => 'Mitra Baru',
            'email' => 'mitra.baru@example.com',
            'phone' => '081234567890',
            'role' => 'Mitra',
            'password' => 'rahasia-123',
            'is_active' => true,
            'mitra_monthly_fee' => 150000,
            'mitra_access_until' => null,
            ...$overrides,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function customerPayload(Customer $customer, array $overrides = []): array
    {
        return [
            'router_id' => $customer->router_id,
            'package_id' => $customer->package_id,
            'name' => $customer->name,
            'whatsapp' => $customer->whatsapp,
            'pppoe_username' => $customer->pppoe_username,
            'billing_cycle' => 'fixed',
            'billing_day' => 1,
            'due_days' => 7,
            'installed_at' => '2026-11-15',
            'status' => 'active',
            ...$overrides,
        ];
    }

    public function test_owner_creates_mitra_and_initial_invoice_is_issued(): void
    {
        $this->actingAs($this->owner())->post('/users', $this->userPayload())->assertSessionHasNoErrors();

        $mitra = User::where('email', 'mitra.baru@example.com')->firstOrFail();
        $this->assertTrue($mitra->isMitra());
        $this->assertSame(150000, $mitra->mitra_monthly_fee);
        $this->assertNull($mitra->mitra_access_until);

        $invoice = Invoice::where('mitra_id', $mitra->id)->sole();
        $this->assertSame(150000, $invoice->total);
        $this->assertSame(InvoiceStatus::Unpaid, $invoice->status);
    }

    public function test_free_mitra_gets_no_invoice_and_non_mitra_fields_are_cleared(): void
    {
        $owner = $this->owner();
        $this->actingAs($owner)->post('/users', $this->userPayload(['mitra_monthly_fee' => 0]))->assertSessionHasNoErrors();
        $this->assertSame(0, Invoice::count());

        $this->post('/users', $this->userPayload(['email' => 'tek@example.com', 'phone' => '081200000001', 'role' => 'Teknisi', 'mitra_monthly_fee' => 99, 'mitra_access_until' => '2027-01-01']))->assertSessionHasNoErrors();
        $teknisi = User::where('email', 'tek@example.com')->firstOrFail();
        $this->assertSame(0, $teknisi->mitra_monthly_fee);
        $this->assertNull($teknisi->mitra_access_until);
    }

    public function test_fee_is_required_for_mitra_role(): void
    {
        $this->actingAs($this->owner())
            ->post('/users', $this->userPayload(['mitra_monthly_fee' => null]))
            ->assertSessionHasErrors('mitra_monthly_fee');
    }

    public function test_changing_fee_updates_the_open_initial_invoice(): void
    {
        $owner = $this->owner();
        $this->actingAs($owner)->post('/users', $this->userPayload())->assertSessionHasNoErrors();
        $mitra = User::where('email', 'mitra.baru@example.com')->firstOrFail();

        $this->put("/users/{$mitra->id}", $this->userPayload(['password' => '', 'mitra_monthly_fee' => 200000]))->assertSessionHasNoErrors();

        $invoice = Invoice::where('mitra_id', $mitra->id)->sole();
        $this->assertSame(200000, $invoice->total);
        $this->assertSame(200000, $invoice->subtotal);
        $this->assertSame(200000, $invoice->items()->sole()->amount);
    }

    public function test_changing_fee_does_not_touch_partially_paid_invoice(): void
    {
        $owner = $this->owner();
        $mitra = $this->mitra(100000, null);
        $invoice = Invoice::factory()->create(['customer_id' => null, 'mitra_id' => $mitra->id, 'total' => 100000, 'subtotal' => 100000, 'amount_paid' => 40000, 'status' => InvoiceStatus::Partial]);

        $this->actingAs($owner)->put("/users/{$mitra->id}", $this->userPayload(['email' => $mitra->email, 'phone' => $mitra->phone, 'password' => '', 'mitra_monthly_fee' => 300000]))->assertSessionHasNoErrors();

        $this->assertSame(100000, $invoice->refresh()->total);
    }

    public function test_role_change_away_from_mitra_is_blocked_while_holding_customers(): void
    {
        $mitra = $this->mitra();
        Customer::factory()->create(['mitra_id' => $mitra->id]);

        $this->actingAs($this->owner())
            ->put("/users/{$mitra->id}", $this->userPayload(['email' => $mitra->email, 'phone' => $mitra->phone, 'role' => 'Teknisi', 'password' => '']))
            ->assertRedirect();

        $this->assertTrue($mitra->refresh()->isMitra());
    }

    public function test_role_change_away_from_mitra_succeeds_without_customers_and_clears_fields(): void
    {
        $mitra = $this->mitra();

        $this->actingAs($this->owner())
            ->put("/users/{$mitra->id}", $this->userPayload(['email' => $mitra->email, 'phone' => $mitra->phone, 'role' => 'Teknisi', 'password' => '']))
            ->assertSessionHasNoErrors();

        $mitra->refresh();
        $this->assertFalse($mitra->isMitra());
        $this->assertSame(0, $mitra->mitra_monthly_fee);
        $this->assertNull($mitra->mitra_access_until);
    }

    public function test_users_index_exposes_mitra_fields(): void
    {
        $mitra = $this->mitra(120000, '+5 days');
        Customer::factory()->count(2)->create(['mitra_id' => $mitra->id]);

        $this->actingAs($this->owner())->get('/users')->assertInertia(fn (Assert $page) => $page
            ->component('Users/Index')
            ->where('users.data', fn ($rows) => collect($rows)->contains(fn ($row) => $row['id'] === $mitra->id
                && $row['mitra_monthly_fee'] === 120000
                && $row['mitra_customers_count'] === 2
                && $row['mitra_has_access'] === true)));
    }

    public function test_admin_cannot_change_customer_owner(): void
    {
        Queue::fake();
        $mitra = $this->mitra();
        $customer = Customer::factory()->create();

        $this->actingAs($this->admin())
            ->put("/customers/{$customer->id}", $this->customerPayload($customer, ['mitra_id' => $mitra->id]))
            ->assertSessionHasNoErrors();

        $this->assertNull($customer->refresh()->mitra_id);

        $this->post('/customers', $this->customerPayload($customer, ['pppoe_username' => 'baru.user', 'pppoe_password' => 'rahasia-pppoe', 'mitra_id' => $mitra->id]))
            ->assertSessionHasNoErrors();
        $this->assertNull(Customer::where('pppoe_username', 'baru.user')->firstOrFail()->mitra_id);
    }

    public function test_owner_assigns_customer_to_mitra_on_create_and_update(): void
    {
        Queue::fake();
        $mitra = $this->mitra();
        $customer = Customer::factory()->create();
        $owner = $this->owner();

        $this->actingAs($owner)->put("/customers/{$customer->id}", $this->customerPayload($customer, ['mitra_id' => $mitra->id]))->assertSessionHasNoErrors();
        $this->assertSame($mitra->id, $customer->refresh()->mitra_id);

        $this->put("/customers/{$customer->id}", $this->customerPayload($customer, ['mitra_id' => null]))->assertSessionHasNoErrors();
        $this->assertNull($customer->refresh()->mitra_id);

        $this->post('/customers', $this->customerPayload($customer, ['pppoe_username' => 'baru.user', 'pppoe_password' => 'rahasia-pppoe', 'mitra_id' => $mitra->id]))->assertSessionHasNoErrors();
        $this->assertSame($mitra->id, Customer::where('pppoe_username', 'baru.user')->firstOrFail()->mitra_id);
    }

    public function test_owner_cannot_assign_customer_to_non_mitra_user(): void
    {
        Queue::fake();
        $customer = Customer::factory()->create();

        $this->actingAs($this->owner())
            ->put("/customers/{$customer->id}", $this->customerPayload($customer, ['mitra_id' => $this->admin()->id]))
            ->assertSessionHasErrors('mitra_id');
    }

    public function test_assigning_customer_to_mitra_expires_pending_gateway_payments(): void
    {
        Queue::fake();
        $mitra = $this->mitra();
        $customer = Customer::factory()->create();
        $invoice = Invoice::factory()->create(['customer_id' => $customer->id]);
        $gateway = Payment::factory()->create(['invoice_id' => $invoice->id, 'method' => PaymentMethod::Gateway, 'status' => PaymentStatus::Pending]);
        $cash = Payment::factory()->create(['invoice_id' => $invoice->id, 'method' => PaymentMethod::Cash, 'status' => PaymentStatus::Pending]);

        $this->actingAs($this->owner())
            ->put("/customers/{$customer->id}", $this->customerPayload($customer, ['mitra_id' => $mitra->id]))
            ->assertSessionHasNoErrors();

        $this->assertSame(PaymentStatus::Expired, $gateway->refresh()->status);
        $this->assertSame(PaymentStatus::Pending, $cash->refresh()->status);
    }

    public function test_bulk_move_owner_returns_customers_to_owner_and_is_owner_only(): void
    {
        $mitra = $this->mitra();
        $customers = Customer::factory()->count(3)->create(['mitra_id' => $mitra->id]);
        $ids = $customers->pluck('id')->all();

        $this->actingAs($this->admin())->post('/customers/move-owner', ['ids' => $ids, 'mitra_id' => null])->assertForbidden();
        $this->assertSame(3, Customer::where('mitra_id', $mitra->id)->count());

        $this->actingAs($this->owner())->post('/customers/move-owner', ['ids' => $ids, 'mitra_id' => null])->assertSessionHasNoErrors();
        $this->assertSame(0, Customer::whereNotNull('mitra_id')->count());

        $other = $this->mitra();
        $this->post('/customers/move-owner', ['ids' => [$ids[0]], 'mitra_id' => $other->id])->assertSessionHasNoErrors();
        $this->assertSame($other->id, Customer::find($ids[0])->mitra_id);

        $this->post('/customers/move-owner', ['ids' => [$ids[0]], 'mitra_id' => $this->admin()->id])->assertSessionHasErrors('mitra_id');
    }

    public function test_customer_index_filters_by_owner(): void
    {
        $mitra = $this->mitra();
        $other = $this->mitra();
        Customer::factory()->create(['mitra_id' => $mitra->id, 'name' => 'Milik Mitra']);
        Customer::factory()->create(['mitra_id' => $other->id]);
        Customer::factory()->create(['name' => 'Milik Saya']);
        $owner = $this->owner();

        $this->actingAs($owner)->get('/customers')->assertInertia(fn (Assert $page) => $page
            ->has('customers.data', 3)
            ->has('mitras', 2)
            ->where('can_assign_mitra', true));

        $this->get('/customers?pemilik=saya')->assertInertia(fn (Assert $page) => $page
            ->has('customers.data', 1)->where('customers.data.0.name', 'Milik Saya'));

        $this->get("/customers?pemilik={$mitra->id}")->assertInertia(fn (Assert $page) => $page
            ->has('customers.data', 1)
            ->where('customers.data.0.name', 'Milik Mitra')
            ->where('customers.data.0.mitra.name', $mitra->name));
    }

    public function test_deactivated_mitra_keeps_customers(): void
    {
        $mitra = $this->mitra();
        $customer = Customer::factory()->create(['mitra_id' => $mitra->id]);

        $this->actingAs($this->owner())
            ->put("/users/{$mitra->id}", $this->userPayload(['email' => $mitra->email, 'phone' => $mitra->phone, 'password' => '', 'is_active' => false, 'mitra_monthly_fee' => $mitra->mitra_monthly_fee, 'mitra_access_until' => $mitra->mitra_access_until->toDateString()]))
            ->assertSessionHasNoErrors();

        $this->assertFalse($mitra->refresh()->is_active);
        $this->assertSame($mitra->id, $customer->refresh()->mitra_id);
    }

    public function test_admin_invoice_list_shows_mitra_invoice_and_is_searchable_by_mitra_name(): void
    {
        $mitra = $this->mitra(100000, null);
        $mitra->forceFill(['name' => 'Sinar Mitra Jaya'])->save();
        $invoice = Invoice::factory()->create(['customer_id' => null, 'mitra_id' => $mitra->id, 'total' => 100000]);
        Invoice::factory()->create();

        $this->actingAs($this->admin())->get('/invoices?search=Sinar')->assertInertia(fn (Assert $page) => $page
            ->component('Invoices/Index')
            ->has('invoices.data', 1)
            ->where('invoices.data.0.id', $invoice->id)
            ->where('invoices.data.0.mitra.name', 'Sinar Mitra Jaya'));
    }

    public function test_admin_can_record_cash_for_mitra_access_invoice(): void
    {
        $mitra = $this->mitra(100000, '+2 days');
        $invoice = Invoice::factory()->create(['customer_id' => null, 'mitra_id' => $mitra->id, 'total' => 100000, 'subtotal' => 100000]);
        $before = $mitra->mitra_access_until->toDateString();

        $this->actingAs($this->admin())->post("/invoices/{$invoice->id}/payments", ['amount' => 100000])->assertSessionHasNoErrors();

        $this->assertSame(InvoiceStatus::Paid, $invoice->refresh()->status);
        $this->assertNotSame($before, $mitra->refresh()->mitra_access_until->toDateString());
    }

    public function test_integer_casts_for_mitra_id(): void
    {
        $mitra = $this->mitra();
        $customer = Customer::factory()->create(['mitra_id' => $mitra->id]);
        $invoice = Invoice::factory()->create(['customer_id' => $customer->id, 'mitra_id' => $mitra->id]);

        $this->assertIsInt(Customer::find($customer->id)->mitra_id);
        $this->assertIsInt(Invoice::find($invoice->id)->mitra_id);
    }

    public function test_access_date_is_plain_date_and_survives_round_trip_save(): void
    {
        $mitra = $this->mitra(100000, '+6 days');
        $expected = $mitra->mitra_access_until->toDateString();
        $owner = $this->owner();
        $row = null;

        $this->actingAs($owner)->get('/users')->assertInertia(function (Assert $page) use ($mitra, &$row) {
            $row = collect($page->toArray()['props']['users']['data'])->firstWhere('id', $mitra->id);

            return $page;
        });
        $this->assertSame($expected, $row['mitra_access_until']);

        $this->put("/users/{$mitra->id}", $this->userPayload(['email' => $mitra->email, 'phone' => $mitra->phone, 'password' => '', 'name' => 'Nama Baru', 'mitra_monthly_fee' => $row['mitra_monthly_fee'], 'mitra_access_until' => $row['mitra_access_until']]))->assertSessionHasNoErrors();

        $this->assertSame($expected, $mitra->refresh()->mitra_access_until->toDateString());
    }

    public function test_mitra_with_customers_or_invoices_cannot_be_deleted(): void
    {
        $owner = $this->actingAs($this->owner());
        $free = $this->mitra(0, null);
        Customer::factory()->create(['mitra_id' => $free->id]);
        $paid = $this->mitra(100000, null);
        Invoice::factory()->create(['customer_id' => null, 'mitra_id' => $paid->id]);

        $owner->delete("/users/{$free->id}")->assertRedirect();
        $owner->delete("/users/{$paid->id}")->assertRedirect();

        $this->assertNotNull(User::find($free->id));
        $this->assertNotNull(User::find($paid->id));
    }

    public function test_fee_change_expires_pending_gateway_payment_of_open_initial_invoice(): void
    {
        $mitra = $this->mitra(100000, null);
        $invoice = Invoice::factory()->create(['customer_id' => null, 'mitra_id' => $mitra->id, 'total' => 100000, 'subtotal' => 100000]);
        $payment = Payment::factory()->create(['invoice_id' => $invoice->id, 'customer_id' => null, 'method' => PaymentMethod::Gateway, 'status' => PaymentStatus::Pending]);

        $this->actingAs($this->owner())->put("/users/{$mitra->id}", $this->userPayload(['email' => $mitra->email, 'phone' => $mitra->phone, 'password' => '', 'mitra_monthly_fee' => 250000]))->assertSessionHasNoErrors();

        $this->assertSame(250000, $invoice->refresh()->total);
        $this->assertSame(PaymentStatus::Expired, $payment->refresh()->status);
    }

    public function test_fee_zero_cancels_open_initial_invoice_and_expires_gateway_payment(): void
    {
        $mitra = $this->mitra(100000, null);
        $invoice = Invoice::factory()->create(['customer_id' => null, 'mitra_id' => $mitra->id, 'total' => 100000, 'subtotal' => 100000]);
        $payment = Payment::factory()->create(['invoice_id' => $invoice->id, 'customer_id' => null, 'method' => PaymentMethod::Gateway, 'status' => PaymentStatus::Pending]);

        $this->actingAs($this->owner())->put("/users/{$mitra->id}", $this->userPayload(['email' => $mitra->email, 'phone' => $mitra->phone, 'password' => '', 'mitra_monthly_fee' => 0]))->assertSessionHasNoErrors();

        $this->assertSame(InvoiceStatus::Cancelled, $invoice->refresh()->status);
        $this->assertSame(PaymentStatus::Expired, $payment->refresh()->status);
    }

    /**
     * Bayar lunas sebuah invoice akses lewat gateway seperti yang dilakukan webhook.
     */
    private function payAccessInvoiceOnline(Invoice $invoice): void
    {
        $payment = Payment::factory()->create(['invoice_id' => $invoice->id, 'customer_id' => null, 'method' => PaymentMethod::Gateway, 'status' => PaymentStatus::Pending, 'amount' => $invoice->total, 'paid_at' => null]);

        app(ApplyPayment::class)->handle($payment, 'REF-1');
    }

    public function test_saving_unchanged_form_keeps_access_extended_by_payment_made_while_form_was_open(): void
    {
        $owner = $this->owner();
        $this->actingAs($owner)->post('/users', $this->userPayload())->assertSessionHasNoErrors();
        $mitra = User::where('email', 'mitra.baru@example.com')->firstOrFail();

        // Owner membuka formulir saat tanggal akses masih kosong; sementara itu mitra membayar invoice aktivasi.
        $this->payAccessInvoiceOnline(Invoice::where('mitra_id', $mitra->id)->sole());
        $paidUntil = $mitra->refresh()->mitra_access_until->toDateString();

        $this->put("/users/{$mitra->id}", $this->userPayload(['password' => '', 'name' => 'Nama Baru', 'mitra_access_until' => '', 'mitra_access_until_original' => '']))->assertSessionHasNoErrors();

        $mitra->refresh();
        $this->assertSame('Nama Baru', $mitra->name);
        $this->assertSame($paidUntil, $mitra->mitra_access_until?->toDateString());
        $this->assertSame(1, Invoice::where('mitra_id', $mitra->id)->count());
    }

    public function test_owner_can_still_change_access_date_explicitly(): void
    {
        $mitra = $this->mitra(100000, '+6 days');
        $original = $mitra->mitra_access_until->toDateString();
        $changed = now()->addDays(40)->toDateString();

        $this->actingAs($this->owner())->put("/users/{$mitra->id}", $this->userPayload(['email' => $mitra->email, 'phone' => $mitra->phone, 'password' => '', 'mitra_access_until' => $changed, 'mitra_access_until_original' => $original]))->assertSessionHasNoErrors();

        $this->assertSame($changed, $mitra->refresh()->mitra_access_until->toDateString());
    }

    public function test_failed_activation_invoice_is_reported_in_the_final_toast(): void
    {
        $owner = $this->owner();
        $this->actingAs($owner)->post('/users', $this->userPayload())->assertSessionHasNoErrors();
        $mitra = User::where('email', 'mitra.baru@example.com')->firstOrFail();
        $this->payAccessInvoiceOnline(Invoice::where('mitra_id', $mitra->id)->sole());
        $paidUntil = $mitra->refresh()->mitra_access_until->toDateString();

        // Owner sengaja mengosongkan tanggal akses di hari yang sama: invoice aktivasi hari ini sudah dibayar, jadi tidak bisa diterbitkan ulang.
        $this->put("/users/{$mitra->id}", $this->userPayload(['password' => '', 'mitra_access_until' => '', 'mitra_access_until_original' => $paidUntil]))->assertSessionHasNoErrors();

        $toast = session('inertia.flash_data')['toast'] ?? null;
        $this->assertSame('error', $toast['type'] ?? null);
        $this->assertStringContainsString('invoice aktivasi belum terbit', $toast['message']);
    }

    public function test_customers_cannot_be_assigned_to_a_deactivated_mitra(): void
    {
        Queue::fake();
        $inactive = $this->mitra();
        $inactive->update(['is_active' => false]);
        $customer = Customer::factory()->create();
        $owner = $this->owner();

        $this->actingAs($owner)->put("/customers/{$customer->id}", $this->customerPayload($customer, ['mitra_id' => $inactive->id]))->assertSessionHasErrors('mitra_id');
        $this->post('/customers', $this->customerPayload($customer, ['pppoe_username' => 'baru.user', 'pppoe_password' => 'rahasia-pppoe', 'mitra_id' => $inactive->id]))->assertSessionHasErrors('mitra_id');
        $this->post('/customers/move-owner', ['ids' => [$customer->id], 'mitra_id' => $inactive->id])->assertSessionHasErrors('mitra_id');

        $this->assertNull($customer->refresh()->mitra_id);
        $this->assertSame(1, Customer::count());
    }

    public function test_customer_of_a_deactivated_mitra_can_still_be_edited_or_moved_away(): void
    {
        Queue::fake();
        $inactive = $this->mitra();
        $customer = Customer::factory()->create(['mitra_id' => $inactive->id]);
        $inactive->update(['is_active' => false]);
        $owner = $this->owner();

        $this->actingAs($owner)->put("/customers/{$customer->id}", $this->customerPayload($customer, ['name' => 'Nama Baru', 'mitra_id' => $inactive->id]))->assertSessionHasNoErrors();
        $this->assertSame('Nama Baru', $customer->refresh()->name);
        $this->assertSame($inactive->id, $customer->mitra_id);

        $this->post('/customers/move-owner', ['ids' => [$customer->id], 'mitra_id' => null])->assertSessionHasNoErrors();
        $this->assertNull($customer->refresh()->mitra_id);
    }

    public function test_assign_action_rejects_a_deactivated_mitra(): void
    {
        $inactive = $this->mitra();
        $inactive->update(['is_active' => false]);
        $customer = Customer::factory()->create();

        try {
            app(AssignCustomerMitra::class)->handle($customer, $inactive);
            $this->fail('Mitra nonaktif seharusnya ditolak.');
        } catch (ValidationException $exception) {
            $this->assertArrayHasKey('mitra_id', $exception->errors());
        }

        $this->assertNull($customer->refresh()->mitra_id);
    }
}
