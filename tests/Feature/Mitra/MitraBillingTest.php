<?php

namespace Tests\Feature\Mitra;

use App\Actions\Payment\ApplyPayment;
use App\Actions\Payment\CreateOnlinePayment;
use App\Enums\InvoiceItemType;
use App\Enums\InvoiceStatus;
use App\Enums\PaymentGatewayDriver;
use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Jobs\Billing\GenerateMitraInvoicesJob;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\PaymentGateway;
use App\Models\WhatsappMessage;
use App\Services\Mitra\MitraInvoiceGenerator;
use App\Services\Settings\SettingService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\ValidationException;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class MitraBillingTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    private CarbonImmutable $today;

    protected function setUp(): void
    {
        parent::setUp();

        $this->today = CarbonImmutable::today();
        app(SettingService::class)->set('billing', 'mitra_invoice_days_before', '3');
    }

    private function generator(): MitraInvoiceGenerator
    {
        return app(MitraInvoiceGenerator::class);
    }

    private function activeTripay(): void
    {
        PaymentGateway::factory()->create([
            'driver' => PaymentGatewayDriver::Tripay,
            'is_active' => true,
            'enabled_channels' => ['QRIS'],
            'credentials' => ['merchant_code' => 'T0001', 'api_key' => 'api-key', 'private_key' => 'private-key'],
        ]);
    }

    private function gatewayPaymentFor(Invoice $invoice): Payment
    {
        return Payment::factory()->create([
            'invoice_id' => $invoice->id,
            'customer_id' => null,
            'method' => PaymentMethod::Gateway,
            'channel' => 'QRIS',
            'merchant_ref' => Payment::newReference('INV'.$invoice->id),
            'amount' => $invoice->total,
            'status' => PaymentStatus::Pending,
            'paid_at' => null,
        ]);
    }

    public function test_invoice_is_issued_inside_lead_window(): void
    {
        $mitra = $this->mitra(100000, $this->today->addDays(3)->toDateString());

        $invoice = $this->generator()->generateFor($mitra, $this->today);

        $this->assertSame(1, Invoice::count());
        $this->assertSame($mitra->id, $invoice->mitra_id);
        $this->assertNull($invoice->customer_id);
        $this->assertNull($invoice->vpn_account_id);
        $this->assertSame(100000, $invoice->total);
        $this->assertSame($this->today->addDays(4)->toDateString(), $invoice->period_start->toDateString());
        $this->assertSame($this->today->addDays(4)->addMonthNoOverflow()->subDay()->toDateString(), $invoice->period_end->toDateString());
        $this->assertSame($this->today->addDays(3)->toDateString(), $invoice->due_date->toDateString());
        $this->assertSame(InvoiceItemType::MitraAccess, $invoice->items()->sole()->type);

        $this->assertNull($this->generator()->generateFor($this->mitra(100000, $this->today->addDays(4)->toDateString()), $this->today));
    }

    public function test_generator_is_idempotent(): void
    {
        $mitra = $this->mitra(100000, $this->today->addDays(2)->toDateString());

        (new GenerateMitraInvoicesJob)->handle($this->generator());
        (new GenerateMitraInvoicesJob)->handle($this->generator());

        $this->assertSame(1, $mitra->mitraInvoices()->count());
    }

    public function test_zero_fee_and_inactive_mitra_are_not_billed(): void
    {
        $free = $this->mitra(0, $this->today->addDay()->toDateString());
        $inactive = $this->mitra(100000, $this->today->addDay()->toDateString());
        $inactive->forceFill(['is_active' => false])->save();
        $notMitra = $this->admin();
        $notMitra->forceFill(['mitra_monthly_fee' => 100000, 'mitra_access_until' => $this->today->addDay()->toDateString()])->save();

        $this->assertNull($this->generator()->generateFor($free, $this->today));
        $this->assertNull($this->generator()->generateFor($inactive->refresh(), $this->today));
        $this->assertNull($this->generator()->generateFor($notMitra->refresh(), $this->today));

        (new GenerateMitraInvoicesJob)->handle($this->generator());

        $this->assertSame(0, Invoice::count());
    }

    public function test_initial_invoice_due_today_for_new_mitra(): void
    {
        $mitra = $this->mitra(150000, null);

        $this->assertNull($this->generator()->generateFor($mitra, $this->today));

        $invoice = $this->generator()->issueInitial($mitra, $this->today);

        $this->assertSame($mitra->id, $invoice->mitra_id);
        $this->assertSame(150000, $invoice->total);
        $this->assertSame($this->today->toDateString(), $invoice->period_start->toDateString());
        $this->assertSame($this->today->addMonthNoOverflow()->subDay()->toDateString(), $invoice->period_end->toDateString());
        $this->assertSame($this->today->toDateString(), $invoice->due_date->toDateString());

        $again = $this->generator()->issueInitial($mitra, $this->today);

        $this->assertTrue($again->is($invoice));
        $this->assertSame(1, Invoice::count());
    }

    public function test_initial_invoice_can_be_reissued_after_cancel_same_day(): void
    {
        $mitra = $this->mitra(150000, null);
        $cancelled = $this->generator()->issueInitial($mitra, $this->today);
        $cancelled->update(['status' => InvoiceStatus::Cancelled]);
        $mitra->forceFill(['mitra_monthly_fee' => 175000])->save();

        $invoice = $this->generator()->issueInitial($mitra->refresh(), $this->today);

        $this->assertSame(InvoiceStatus::Unpaid, $invoice->status);
        $this->assertSame(175000, $invoice->total);
        $this->assertSame(175000, $invoice->items()->sole()->amount);
        $this->assertSame($this->today->toDateString(), $invoice->due_date->toDateString());
        $this->assertSame(1, Invoice::withTrashed()->count());

        $invoice->update(['status' => InvoiceStatus::Cancelled]);
        $invoice->delete();

        $reissued = $this->generator()->issueInitial($mitra, $this->today);

        $this->assertSame(InvoiceStatus::Unpaid, $reissued->status);
        $this->assertFalse($reissued->trashed());
        $this->assertSame(1, Invoice::withTrashed()->count());
        $this->assertSame(3, WhatsappMessage::where('phone', $mitra->phone)->count());
    }

    public function test_paid_access_invoice_extends_access(): void
    {
        $mitra = $this->mitra(100000, $this->today->subDays(5)->toDateString());
        $this->assertFalse($mitra->hasActiveMitraAccess($this->today));
        $invoice = $this->generator()->generateFor($mitra, $this->today);

        $this->assertTrue(app(ApplyPayment::class)->handle($this->gatewayPaymentFor($invoice), 'T0001-REF'));

        $mitra->refresh();
        $this->assertSame(InvoiceStatus::Paid, $invoice->fresh()->status);
        $this->assertSame($invoice->period_end->toDateString(), $mitra->mitra_access_until->toDateString());
        $this->assertTrue($mitra->hasActiveMitraAccess($this->today));
    }

    public function test_first_activation_counts_a_full_month_from_payment(): void
    {
        $mitra = $this->mitra(100000, null);
        $invoice = $this->generator()->issueInitial($mitra, $this->today->subDays(10));

        app(ApplyPayment::class)->handle($this->gatewayPaymentFor($invoice), 'T0001-REF');

        $this->assertSame($this->today->addMonthNoOverflow()->subDay()->toDateString(), $mitra->refresh()->mitra_access_until->toDateString());
    }

    public function test_long_lapsed_mitra_paying_old_renewal_invoice_regains_a_full_month(): void
    {
        $this->travelTo(CarbonImmutable::parse('2026-01-01 09:00'));
        $mitra = $this->mitra(100000, '2026-01-03');
        $invoice = $this->generator()->generateFor($mitra, CarbonImmutable::today());
        $this->assertSame('2026-02-03', $invoice->period_end->toDateString());

        // Baru dibayar lebih dari sebulan kemudian: akhir periode invoice sudah lewat.
        $this->travelTo(CarbonImmutable::parse('2026-02-15 09:00'));
        app(ApplyPayment::class)->handle($this->gatewayPaymentFor($invoice), 'T0001-REF');

        $mitra->refresh();
        $this->assertSame('2026-03-14', $mitra->mitra_access_until->toDateString());
        $this->assertTrue($mitra->hasActiveMitraAccess());
        $this->assertNull($this->generator()->generateFor($mitra, CarbonImmutable::parse('2026-02-16')));
    }

    public function test_access_invoice_whatsapp_waits_for_the_outer_transaction_to_commit(): void
    {
        $mitra = $this->mitra(100000, null);

        DB::transaction(function () use ($mitra): void {
            $this->generator()->issueInitial($mitra, $this->today);

            $this->assertSame(1, Invoice::where('mitra_id', $mitra->id)->count());
            $this->assertSame(0, WhatsappMessage::where('phone', $mitra->phone)->count());
        });

        $this->assertSame(1, WhatsappMessage::where('phone', $mitra->phone)->count());
    }

    public function test_online_payment_is_refused_for_mitra_customer(): void
    {
        $this->activeTripay();
        Http::fake();
        $mitra = $this->mitra();
        $customer = Customer::factory()->create(['mitra_id' => $mitra->id]);
        $invoice = Invoice::factory()->create(['customer_id' => $customer->id, 'total' => 150000]);

        try {
            app(CreateOnlinePayment::class)->handle($invoice, 'QRIS');
            $this->fail('Pembayaran online pelanggan mitra seharusnya ditolak.');
        } catch (ValidationException $exception) {
            $this->assertSame(['Pelanggan ini membayar tunai melalui mitra.'], $exception->errors()['invoice_number']);
        }

        Http::assertNothingSent();
        $this->assertSame(0, Payment::count());
    }

    public function test_online_payment_for_access_invoice_returns_to_mitra_billing(): void
    {
        $this->activeTripay();
        Http::fake(['tripay.co.id/*' => Http::response(['success' => true, 'data' => [
            'reference' => 'T0001-REF', 'checkout_url' => 'https://tripay.co.id/checkout/T0001-REF', 'expired_time' => now()->addDay()->timestamp,
        ]])]);
        $mitra = $this->mitra(100000, null);
        $invoice = $this->generator()->issueInitial($mitra, $this->today);

        $payment = app(CreateOnlinePayment::class)->handle($invoice, 'QRIS');

        $this->assertSame('https://tripay.co.id/checkout/T0001-REF', $payment->checkout_url);
        $this->assertNull($payment->customer_id);
        $this->assertNull($payment->mitra_id);
        Http::assertSent(fn (Request $request): bool => str_contains((string) $request['return_url'], '/mitra/tagihan-akses')
            && $request['customer_name'] === $mitra->name
            && $request['customer_phone'] === $mitra->phone
            && str_starts_with((string) $request['customer_email'], 'mitra'.$mitra->id.'@'));
    }

    public function test_access_invoice_whatsapp_goes_to_mitra_phone(): void
    {
        $mitra = $this->mitra(100000, $this->today->addDays(2)->toDateString());

        $invoice = $this->generator()->generateFor($mitra, $this->today);

        $issued = WhatsappMessage::sole();
        $this->assertSame($mitra->phone, $issued->phone);
        $this->assertNull($issued->customer_id);
        $this->assertStringContainsString($invoice->invoice_number, $issued->body);
        $this->assertStringContainsString(route('mitra.billing'), $issued->body);

        WhatsappMessage::query()->delete();
        app(ApplyPayment::class)->handle($this->gatewayPaymentFor($invoice), 'T0001-REF');

        $this->assertSame(2, WhatsappMessage::where('phone', $mitra->phone)->count());
        $this->assertSame(0, WhatsappMessage::where('phone', '!=', $mitra->phone)->count());
    }
}
