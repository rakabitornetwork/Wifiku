<?php

namespace Tests\Feature\Services\Billing;

use App\Enums\BillingCycle;
use App\Enums\BillingMode;
use App\Enums\CustomerStatus;
use App\Enums\InvoiceItemType;
use App\Enums\WhatsappMessageType;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Package;
use App\Models\WhatsappMessage;
use App\Services\Billing\InvoiceGeneratorService;
use App\Services\Network\IsolationService;
use App\Services\Settings\SettingService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class InvoiceGeneratorServiceTest extends TestCase
{
    use RefreshDatabase;

    /**
     * Tes di kelas ini mengukur perilaku bayar di muka; mode bayar di akhir diuji terpisah dan menyetel modenya sendiri.
     */
    protected function setUp(): void
    {
        parent::setUp();

        $this->setBillingMode('prepaid');
    }

    private function setBillingMode(string $mode): void
    {
        $this->app->make(SettingService::class)->set('billing', 'mode', $mode);
    }

    private function generator(): InvoiceGeneratorService
    {
        return $this->app->make(InvoiceGeneratorService::class);
    }

    private function customer(array $attributes = []): Customer
    {
        return Customer::factory()->for(Package::factory()->create(['name' => 'Home 20', 'price' => 300000]))->create([
            'billing_cycle' => BillingCycle::Fixed,
            'billing_day' => 1,
            'due_days' => 7,
            'installed_at' => '2026-01-10',
            ...$attributes,
        ]);
    }

    /**
     * @return array<string, array{int, string, string, string}>
     */
    public static function cycles(): array
    {
        return [
            'on the billing day' => [5, '2026-11-05', '2026-11-05', '2026-12-04'],
            'after the billing day' => [5, '2026-11-20', '2026-11-05', '2026-12-04'],
            'before the billing day' => [5, '2026-11-03', '2026-10-05', '2026-11-04'],
            'january before billing day' => [10, '2026-01-02', '2025-12-10', '2026-01-09'],
            'billing day 28 in february' => [28, '2026-03-10', '2026-02-28', '2026-03-27'],
        ];
    }

    #[DataProvider('cycles')]
    public function test_cycle_starts_on_billing_day_and_ends_the_day_before_the_next(int $billingDay, string $date, string $start, string $end): void
    {
        [$cycleStart, $cycleEnd] = $this->generator()->cycleContaining($billingDay, CarbonImmutable::parse($date));

        $this->assertSame($start, $cycleStart->toDateString());
        $this->assertSame($end, $cycleEnd->toDateString());
    }

    public function test_full_cycle_invoice_for_established_customer(): void
    {
        $invoice = $this->generator()->generateFor($this->customer(), CarbonImmutable::parse('2026-11-01'));

        $this->assertSame('2026-11-01', $invoice->period_start->toDateString());
        $this->assertSame('2026-11-30', $invoice->period_end->toDateString());
        $this->assertSame('2026-11-08', $invoice->due_date->toDateString());
        $this->assertSame(300000, $invoice->total);
        $this->assertFalse($invoice->is_prorated);
        $this->assertSame(InvoiceItemType::Package, $invoice->items()->sole()->type);
        $this->assertSame('INV/2611/00001', $invoice->invoice_number);
    }

    public function test_postpaid_bills_the_period_that_just_ended_on_the_billing_day(): void
    {
        $this->setBillingMode('postpaid');
        $customer = $this->customer(['billing_day' => 20, 'due_days' => 0, 'installed_at' => '2022-01-01']);

        $invoice = $this->generator()->generateFor($customer, CarbonImmutable::parse('2026-12-20'));

        $this->assertSame('2026-11-20', $invoice->period_start->toDateString());
        $this->assertSame('2026-12-19', $invoice->period_end->toDateString());
        $this->assertSame('2026-12-20', $invoice->issue_date->toDateString());
        $this->assertSame('2026-12-20', $invoice->due_date->toDateString());
        $this->assertSame(300000, $invoice->total);
        $this->assertFalse($invoice->is_prorated);
    }

    public function test_postpaid_does_not_bill_a_period_still_in_progress(): void
    {
        $this->setBillingMode('postpaid');
        $customer = $this->customer(['billing_day' => 20, 'installed_at' => '2026-11-20']);

        $this->assertNull($this->generator()->generateFor($customer, CarbonImmutable::parse('2026-11-30')));
        $this->assertSame(0, Invoice::count());
    }

    public function test_postpaid_first_invoice_is_prorated_from_install_date_and_issued_at_period_end(): void
    {
        $this->setBillingMode('postpaid');
        $customer = $this->customer(['billing_day' => 20, 'installed_at' => '2026-11-25']);

        $this->assertNull($this->generator()->generateFor($customer, CarbonImmutable::parse('2026-12-10')));

        $invoice = $this->generator()->generateFor($customer, CarbonImmutable::parse('2026-12-20'));

        $this->assertSame('2026-11-25', $invoice->period_start->toDateString());
        $this->assertSame('2026-12-19', $invoice->period_end->toDateString());
        $this->assertTrue($invoice->is_prorated);
        $this->assertSame(25, $invoice->prorata_days);
    }

    public function test_postpaid_running_again_returns_the_same_invoice(): void
    {
        $this->setBillingMode('postpaid');
        $customer = $this->customer(['billing_day' => 20, 'installed_at' => '2022-01-01']);

        $first = $this->generator()->generateFor($customer, CarbonImmutable::parse('2026-12-20'));
        $again = $this->generator()->generateFor($customer, CarbonImmutable::parse('2026-12-21'));

        $this->assertTrue($first->is($again));
        $this->assertSame(1, Invoice::count());
    }

    public function test_installation_date_does_not_affect_when_billing_starts(): void
    {
        $customer = $this->customer(['installed_at' => '2026-12-05', 'installed_on' => '2022-01-01']);

        $this->assertNull($this->generator()->generateFor($customer, CarbonImmutable::parse('2026-11-30')));
        $this->assertNotNull($this->generator()->generateFor($customer, CarbonImmutable::parse('2026-12-05')));
    }

    public function test_postpaid_with_lead_days_issues_the_invoice_early_but_due_on_the_billing_date(): void
    {
        $this->setBillingMode('postpaid');
        $this->app->make(SettingService::class)->set('billing', 'issue_days_before', '3');
        $customer = $this->customer(['billing_day' => 3, 'due_days' => 0, 'installed_at' => '2026-11-03']);

        $this->assertNull($this->generator()->generateFor($customer, CarbonImmutable::parse('2026-11-29')), 'terlalu dini: periode ini baru ditagih 3 hari sebelum tanggal tagihan');

        $invoice = $this->generator()->generateFor($customer, CarbonImmutable::parse('2026-11-30'));

        $this->assertSame('2026-11-03', $invoice->period_start->toDateString());
        $this->assertSame('2026-12-02', $invoice->period_end->toDateString());
        $this->assertSame('2026-11-30', $invoice->issue_date->toDateString());
        $this->assertSame('2026-12-03', $invoice->due_date->toDateString());
        $this->assertFalse($invoice->is_prorated);
    }

    public function test_the_billing_date_run_after_an_early_invoice_creates_no_duplicate(): void
    {
        $this->setBillingMode('postpaid');
        $this->app->make(SettingService::class)->set('billing', 'issue_days_before', '3');
        $customer = $this->customer(['billing_day' => 3, 'installed_at' => '2026-11-03']);

        $early = $this->generator()->generateFor($customer, CarbonImmutable::parse('2026-11-30'));
        $onTheDay = $this->generator()->generateFor($customer, CarbonImmutable::parse('2026-12-03'));

        $this->assertTrue($early->is($onTheDay));
        $this->assertSame(1, Invoice::count());
    }

    public function test_due_days_are_added_to_the_billing_date_not_the_issue_date(): void
    {
        $this->setBillingMode('postpaid');
        $this->app->make(SettingService::class)->set('billing', 'issue_days_before', '3');
        $customer = $this->customer(['billing_day' => 3, 'due_days' => 2, 'installed_at' => '2026-11-03']);

        $invoice = $this->generator()->generateFor($customer, CarbonImmutable::parse('2026-11-30'));

        $this->assertSame('2026-12-05', $invoice->due_date->toDateString());
    }

    public function test_a_late_run_after_the_billing_date_still_uses_today_as_the_due_base(): void
    {
        $this->setBillingMode('postpaid');
        $this->app->make(SettingService::class)->set('billing', 'issue_days_before', '3');
        $customer = $this->customer(['billing_day' => 3, 'due_days' => 0, 'installed_at' => '2026-11-03']);

        $invoice = $this->generator()->generateFor($customer, CarbonImmutable::parse('2026-12-04'));

        $this->assertSame('2026-12-04', $invoice->due_date->toDateString());
    }

    public function test_lead_days_do_not_apply_in_prepaid_mode(): void
    {
        $this->app->make(SettingService::class)->set('billing', 'issue_days_before', '3');
        $generator = $this->generator();

        $this->assertSame(0, $generator->issueLeadDays());
        $this->assertSame('2026-11-03', $generator->billableCycle(3, CarbonImmutable::parse('2026-11-30'))[0]->toDateString());
    }

    public function test_zero_due_days_makes_invoice_due_on_the_issue_date(): void
    {
        $invoice = $this->generator()->generateFor($this->customer(['due_days' => 0]), CarbonImmutable::parse('2026-11-01'));

        $this->assertSame('2026-11-01', $invoice->issue_date->toDateString());
        $this->assertSame('2026-11-01', $invoice->due_date->toDateString());
    }

    public function test_first_invoice_is_prorated_from_install_date(): void
    {
        $customer = $this->customer(['installed_at' => '2026-11-16']);

        $invoice = $this->generator()->generateFor($customer, CarbonImmutable::parse('2026-11-16'));

        $this->assertTrue($invoice->is_prorated);
        $this->assertSame('2026-11-16', $invoice->period_start->toDateString());
        $this->assertSame('2026-11-30', $invoice->period_end->toDateString());
        $this->assertSame(15, $invoice->prorata_days);
        $this->assertSame(30, $invoice->period_days);
        $this->assertSame(150000, $invoice->total);
        $this->assertSame(InvoiceItemType::Prorata, $invoice->items()->sole()->type);
    }

    public function test_next_cycle_after_prorata_is_billed_in_full(): void
    {
        $customer = $this->customer(['installed_at' => '2026-11-16']);
        $this->generator()->generateFor($customer, CarbonImmutable::parse('2026-11-16'));

        $december = $this->generator()->generateFor($customer, CarbonImmutable::parse('2026-12-01'));

        $this->assertFalse($december->is_prorated);
        $this->assertSame(300000, $december->total);
        $this->assertSame(2, $customer->invoices()->count());
    }

    public function test_running_again_in_the_same_cycle_returns_the_existing_invoice(): void
    {
        $customer = $this->customer(['installed_at' => '2026-11-16']);

        $first = $this->generator()->generateFor($customer, CarbonImmutable::parse('2026-11-16'));
        $second = $this->generator()->generateFor($customer, CarbonImmutable::parse('2026-11-25'));

        $this->assertTrue($first->is($second));
        $this->assertSame(1, Invoice::count());
    }

    public function test_skips_customer_installed_in_the_future(): void
    {
        $this->assertNull($this->generator()->generateFor($this->customer(['installed_at' => '2026-12-05']), CarbonImmutable::parse('2026-11-20')));
    }

    public function test_customer_on_a_free_package_is_never_billed_and_never_isolated(): void
    {
        $free = Customer::factory()->for(Package::factory()->create(['name' => 'Self-Service', 'price' => 0]))->create([
            'billing_cycle' => BillingCycle::Fixed,
            'billing_day' => 1,
            'due_days' => 7,
            'installed_at' => '2026-01-10',
        ]);

        $this->assertNull($this->generator()->generateFor($free, CarbonImmutable::parse('2026-11-01')));
        $this->assertNull($this->generator()->generateFor($free, CarbonImmutable::parse('2026-12-01')));
        $this->assertSame(0, Invoice::count());
        $this->assertSame(0, WhatsappMessage::count());

        $this->assertFalse($this->app->make(IsolationService::class)->shouldIsolate($free->fresh(), CarbonImmutable::parse('2026-12-20')));
    }

    public function test_skips_inactive_and_archived_customers(): void
    {
        $archived = $this->customer();
        $archived->delete();

        $this->assertNull($this->generator()->generateFor($this->customer(['status' => CustomerStatus::Inactive]), CarbonImmutable::parse('2026-11-01')));
        $this->assertNull($this->generator()->generateFor($archived, CarbonImmutable::parse('2026-11-01')));
        $this->assertSame(0, Invoice::count());
    }

    public function test_isolated_customers_keep_being_billed(): void
    {
        $this->assertNotNull($this->generator()->generateFor($this->customer(['status' => CustomerStatus::Isolated]), CarbonImmutable::parse('2026-11-01')));
    }

    public function test_invoice_numbers_increment_within_a_month(): void
    {
        $this->generator()->generateFor($this->customer(), CarbonImmutable::parse('2026-11-01'));
        $second = $this->generator()->generateFor($this->customer(), CarbonImmutable::parse('2026-11-01'));

        $this->assertSame('INV/2611/00002', $second->invoice_number);
    }

    public function test_queues_whatsapp_invoice_notification_with_portal_link(): void
    {
        $customer = $this->customer();

        $this->generator()->generateFor($customer, CarbonImmutable::parse('2026-11-01'));

        $message = $customer->whatsappMessages()->sole();
        $this->assertSame(WhatsappMessageType::Invoice, $message->type);
        $this->assertSame($customer->whatsapp, $message->phone);
        $this->assertStringContainsString('INV/2611/00001', $message->body);
        $this->assertStringContainsString('Rp 300.000', $message->body);
        $this->assertStringContainsString(route('isolir.show', $customer->customer_code), $message->body);
    }

    public function test_existing_invoice_does_not_trigger_another_notification(): void
    {
        $customer = $this->customer();

        $this->generator()->generateFor($customer, CarbonImmutable::parse('2026-11-01'));
        $this->generator()->generateFor($customer, CarbonImmutable::parse('2026-11-02'));

        $this->assertSame(1, $customer->whatsappMessages()->count());
    }

    public function test_the_invoice_message_explains_the_prorata_first_bill_and_the_next_bill(): void
    {
        $customer = $this->customer(['installed_at' => '2026-11-11', 'whatsapp' => '6281234567890']);

        $this->generator()->generateFor($customer, CarbonImmutable::parse('2026-11-11'));

        $first = WhatsappMessage::sole()->body;
        $this->assertStringContainsString('Paket: Home 20 (Rp 300.000/bulan)', $first);
        $this->assertStringContainsString('ditagih 20 dari 30 hari (prorata bulan pertama)', $first);
        $this->assertStringContainsString('Rp 300.000 × 20/30 = Rp 200.000', $first);
        $this->assertStringContainsString('Tagihan berikutnya terbit 01/12/2026', $first);
        $this->assertStringNotContainsString('hari setelahnya', $first);
        $this->assertStringContainsString('biaya penuh Rp 300.000 per bulan', $first);
        $this->assertStringNotContainsString('Tunggakan', $first);

        WhatsappMessage::query()->delete();
        $this->generator()->generateFor($customer->fresh(), CarbonImmutable::parse('2026-12-01'));

        $next = WhatsappMessage::sole()->body;
        $this->assertStringContainsString('Periode: 01/12/2026 s.d. 31/12/2026', $next);
        $this->assertStringContainsString('Biaya bulan ini: Rp 300.000', $next);
        $this->assertStringContainsString('Tunggakan sebelumnya: Rp 200.000 (1 tagihan)', $next);
        $this->assertStringContainsString('Tagihan berikutnya terbit 01/01/2027', $next);
        $this->assertStringNotContainsString('prorata', $next);
    }

    public function test_customer_billing_mode_overrides_the_system_mode(): void
    {
        // Sistem bayar di muka, tetapi pelanggan ini bayar di akhir: pada 2 Des yang ditagih adalah siklus yang baru selesai.
        $this->setBillingMode('prepaid');
        $postpaid = $this->customer(['billing_mode' => BillingMode::Postpaid, 'billing_day' => 1, 'installed_at' => '2026-01-10']);
        $follower = $this->customer(['billing_mode' => null, 'billing_day' => 1, 'installed_at' => '2026-01-10']);

        $today = CarbonImmutable::parse('2026-12-02');
        $this->assertSame('2026-11-30', $this->generator()->billableCycle(1, $today, $postpaid->billing_mode)[1]->toDateString());
        $this->assertSame('2026-12-31', $this->generator()->billableCycle(1, $today, $follower->billing_mode)[1]->toDateString());

        $this->assertSame('2026-11-30', $this->generator()->generateFor($postpaid, $today)->period_end->toDateString());
        $this->assertSame('2026-12-31', $this->generator()->generateFor($follower, $today)->period_end->toDateString());
    }

    public function test_prepaid_customer_follows_a_postpaid_system(): void
    {
        $this->setBillingMode('postpaid');
        $customer = $this->customer(['billing_mode' => BillingMode::Prepaid, 'billing_day' => 1, 'installed_at' => '2026-01-10']);

        $invoice = $this->generator()->generateFor($customer, CarbonImmutable::parse('2026-12-02'));

        $this->assertSame('2026-12-31', $invoice->period_end->toDateString());
    }
}
