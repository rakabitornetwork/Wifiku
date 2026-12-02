<?php

namespace Tests\Feature\Vpn;

use App\Actions\Payment\RecordCashPayment;
use App\Actions\Vpn\DeleteVpnAccount;
use App\Enums\InvoiceStatus;
use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Enums\VpnAccountStatus;
use App\Jobs\Billing\SendDueDateRemindersJob;
use App\Jobs\Notification\SendTelegramMessageJob;
use App\Jobs\Vpn\DeleteLapsedVpnAccountsJob;
use App\Jobs\Vpn\RemoveVpnAccountJob;
use App\Jobs\Vpn\SendVpnWeeklyReminderJob;
use App\Jobs\Vpn\SyncVpnAccountJob;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\VpnAccount;
use App\Models\WhatsappMessage;
use App\Services\Settings\SettingService;
use App\Services\Telegram\TelegramNotifier;
use App\Services\Whatsapp\CustomerNotifier;
use App\Services\Whatsapp\VpnNotifier;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class VpnLifecycleTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    private CarbonImmutable $today;

    protected function setUp(): void
    {
        parent::setUp();

        $this->today = CarbonImmutable::today();
    }

    private function account(array $attributes = []): VpnAccount
    {
        return VpnAccount::factory()->create(['whatsapp' => '6281234567890', 'monthly_price' => 50000, ...$attributes]);
    }

    /**
     * Akun yang mati karena kedaluwarsa $days hari lalu.
     */
    private function lapsed(int $days, array $attributes = []): VpnAccount
    {
        return $this->account([
            'status' => VpnAccountStatus::Disabled,
            'auto_disabled_at' => $this->today->subDays($days - 1),
            'expires_at' => $this->today->subDays($days)->toDateString(),
            ...$attributes,
        ]);
    }

    private function invoiceFor(VpnAccount $account, array $attributes = []): Invoice
    {
        return Invoice::factory()->create([
            'customer_id' => null,
            'vpn_account_id' => $account->id,
            'total' => 50000,
            'subtotal' => 50000,
            'status' => InvoiceStatus::Unpaid,
            ...$attributes,
        ]);
    }

    private function configureTelegram(): void
    {
        $settings = app(SettingService::class);
        $settings->set('telegram', 'enabled', '1');
        $settings->set('telegram', 'bot_token', '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZ', encrypted: true);
        $settings->set('telegram', 'chat_id', '-100123456789');
    }

    // --- Pelunasan manual lewat transfer ---

    public function test_admin_records_a_transfer_payment_that_extends_the_account(): void
    {
        Queue::fake([SyncVpnAccountJob::class]);
        $account = $this->account(['expires_at' => $this->today->addDays(2)->toDateString()]);
        $invoice = $this->invoiceFor($account, ['period_start' => $this->today->addDays(3), 'period_end' => $this->today->addDays(3)->addMonth()->subDay()]);

        $this->actingAs($this->admin())->post("/invoices/{$invoice->id}/payments", ['amount' => 50000, 'method' => 'transfer', 'channel' => 'BCA a.n. Budi'])
            ->assertSessionHasNoErrors();

        $payment = Payment::sole();
        $this->assertSame(PaymentMethod::Transfer, $payment->method);
        $this->assertSame('BCA a.n. Budi', $payment->channel);
        $this->assertStringStartsWith('TRF', $payment->merchant_ref);
        $this->assertSame(PaymentStatus::Paid, $payment->status);
        $this->assertSame(InvoiceStatus::Paid, $invoice->fresh()->status);
        $this->assertTrue($account->fresh()->expires_at->greaterThan($this->today->addDays(2)));
        Queue::assertPushed(SyncVpnAccountJob::class);
    }

    public function test_payment_method_defaults_to_cash_and_rejects_other_methods(): void
    {
        $invoice = $this->invoiceFor($this->account());
        $admin = $this->admin();

        $this->actingAs($admin)->post("/invoices/{$invoice->id}/payments", ['amount' => 10000, 'method' => 'gateway'])->assertSessionHasErrors('method');
        $this->actingAs($admin)->post("/invoices/{$invoice->id}/payments", ['amount' => 10000])->assertSessionHasNoErrors();

        $this->assertSame(PaymentMethod::Cash, Payment::sole()->method);
    }

    public function test_owner_can_void_a_manual_transfer_payment(): void
    {
        $account = $this->account();
        $invoice = $this->invoiceFor($account, ['period_start' => $this->today->addDays(3)]);
        $payment = app(RecordCashPayment::class)->handle($invoice, 50000, $this->admin(), PaymentMethod::Transfer, 'BCA');

        $this->actingAs($this->owner())->get("/invoices/{$invoice->id}/cash-payments")->assertJsonPath('0.method', 'transfer')->assertJsonPath('0.channel', 'BCA');
        $this->actingAs($this->owner())->post("/payments/{$payment->id}/void", ['reason' => 'Salah catat'])->assertSessionHasNoErrors();

        $this->assertSame(PaymentStatus::Voided, $payment->fresh()->status);
        $this->assertSame(InvoiceStatus::Unpaid, $invoice->fresh()->status);
    }

    // --- Template pesan ---

    public function test_owner_can_edit_vpn_template_and_notifier_uses_it(): void
    {
        $account = $this->account(['name' => 'Budi']);
        $owner = $this->owner();

        $this->actingAs($owner)->get('/settings/message-templates')->assertOk()->assertSee('vpn_suspended', false);

        $this->actingAs($owner)->put('/settings/message-templates/vpn_suspended', ['body' => 'Halo {nama}, akun {username} putus. Bayar: {link_bayar}'])->assertSessionHasNoErrors();
        $this->actingAs($owner)->put('/settings/message-templates/vpn_suspended', ['body' => 'Tanpa tautan'])->assertSessionHasErrors('body');

        app(VpnNotifier::class)->suspended($account);

        $this->assertStringStartsWith("Halo Budi, akun {$account->username} putus. Bayar: ", WhatsappMessage::sole()->body);
    }

    // --- Pengingat hari jatuh tempo ---

    public function test_vpn_due_day_reminder_is_sent_once(): void
    {
        $account = $this->account();
        $invoice = $this->invoiceFor($account, ['due_date' => $this->today->toDateString()]);
        $this->invoiceFor($this->account(), ['due_date' => $this->today->addDay()->toDateString()]);
        $this->invoiceFor($this->account(), ['due_date' => $this->today->toDateString(), 'status' => InvoiceStatus::Paid]);

        (new SendDueDateRemindersJob)->handle(app(CustomerNotifier::class), app(VpnNotifier::class));
        (new SendDueDateRemindersJob)->handle(app(CustomerNotifier::class), app(VpnNotifier::class));

        $this->assertSame(1, WhatsappMessage::count());
        $this->assertSame('6281234567890', WhatsappMessage::sole()->phone);
        $this->assertStringContainsString($invoice->invoice_number, WhatsappMessage::sole()->body);
        $this->assertStringContainsString('terputus otomatis', WhatsappMessage::sole()->body);
        $this->assertNotNull($invoice->fresh()->due_reminder_sent_at);
    }

    // --- Hapus otomatis akun yang tidak diperpanjang sebulan ---

    public function test_account_unpaid_for_a_month_is_deleted_with_router_cleanup_and_notices(): void
    {
        Queue::fake([RemoveVpnAccountJob::class, SendTelegramMessageJob::class]);
        $this->configureTelegram();
        $account = $this->lapsed(31);
        $invoice = $this->invoiceFor($account);

        (new DeleteLapsedVpnAccountsJob)->handle(app(DeleteVpnAccount::class), app(VpnNotifier::class), app(TelegramNotifier::class));

        $this->assertModelMissing($account);
        $this->assertSame(InvoiceStatus::Cancelled, $invoice->fresh()->status);
        $this->assertStringContainsString($account->username, $invoice->fresh()->notes);
        Queue::assertPushed(RemoveVpnAccountJob::class, fn (RemoveVpnAccountJob $job): bool => $job->username === $account->username);
        Queue::assertPushed(SendTelegramMessageJob::class, fn (SendTelegramMessageJob $job): bool => str_contains($job->text, 'DIHAPUS OTOMATIS'));
        $this->assertSame(1, WhatsappMessage::where('phone', '6281234567890')->count());
    }

    public function test_only_accounts_lapsed_a_full_month_by_auto_expiry_are_deleted(): void
    {
        Queue::fake([RemoveVpnAccountJob::class]);
        $recent = $this->lapsed(10);
        $manual = $this->lapsed(60, ['auto_disabled_at' => null]);
        $pending = $this->account(['status' => VpnAccountStatus::Pending, 'expires_at' => null]);
        $active = $this->account(['expires_at' => $this->today->subDays(60)->toDateString()]);
        $due = $this->lapsed(31);

        (new DeleteLapsedVpnAccountsJob)->handle(app(DeleteVpnAccount::class), app(VpnNotifier::class), app(TelegramNotifier::class));

        foreach ([$recent, $manual, $pending, $active] as $kept) {
            $this->assertModelExists($kept);
        }
        $this->assertModelMissing($due);
    }

    public function test_account_with_a_partially_paid_invoice_is_kept(): void
    {
        Queue::fake([RemoveVpnAccountJob::class]);
        $account = $this->lapsed(45);
        $this->invoiceFor($account, ['status' => InvoiceStatus::Partial, 'amount_paid' => 20000]);

        (new DeleteLapsedVpnAccountsJob)->handle(app(DeleteVpnAccount::class), app(VpnNotifier::class), app(TelegramNotifier::class));

        $this->assertModelExists($account);
        Queue::assertNothingPushed();
    }

    public function test_paying_before_deletion_saves_the_account(): void
    {
        Queue::fake([RemoveVpnAccountJob::class, SyncVpnAccountJob::class]);
        $account = $this->lapsed(31);
        $invoice = $this->invoiceFor($account, ['period_start' => $this->today, 'period_end' => $this->today->addMonth()->subDay()]);

        app(RecordCashPayment::class)->handle($invoice, 50000, $this->admin(), PaymentMethod::Transfer);
        (new DeleteLapsedVpnAccountsJob)->handle(app(DeleteVpnAccount::class), app(VpnNotifier::class), app(TelegramNotifier::class));

        $this->assertModelExists($account);
        $this->assertSame(VpnAccountStatus::Active, $account->fresh()->status);
    }

    // --- Pengingat mingguan ke Telegram ---

    public function test_weekly_telegram_digest_lists_unpaid_invoices_and_accounts_about_to_be_deleted(): void
    {
        Queue::fake([SendTelegramMessageJob::class]);
        $this->configureTelegram();
        $overdue = $this->invoiceFor($this->account(['name' => 'Budi VPN']), ['due_date' => $this->today->subDays(3)->toDateString()]);
        $this->invoiceFor($this->account(), ['status' => InvoiceStatus::Paid]);
        $soon = $this->lapsed(28, ['name' => 'Sari VPN']);
        $this->lapsed(5, ['name' => 'Masih Lama']);

        (new SendVpnWeeklyReminderJob)->handle(app(TelegramNotifier::class));

        Queue::assertPushed(SendTelegramMessageJob::class, function (SendTelegramMessageJob $job) use ($overdue, $soon): bool {
            return str_contains($job->text, 'PENGINGAT MINGGUAN VPN')
                && str_contains($job->text, 'Budi VPN')
                && str_contains($job->text, '1 lewat jatuh tempo')
                && str_contains($job->text, "Sari VPN ({$soon->username})")
                && ! str_contains($job->text, 'Masih Lama')
                && str_contains($job->text, $overdue->due_date->format('d/m/Y'));
        });
    }

    public function test_weekly_digest_is_silent_when_nothing_is_pending_or_switched_off(): void
    {
        Queue::fake([SendTelegramMessageJob::class]);
        $this->configureTelegram();

        (new SendVpnWeeklyReminderJob)->handle(app(TelegramNotifier::class));
        Queue::assertNothingPushed();

        $this->invoiceFor($this->account());
        app(SettingService::class)->set('telegram', 'alert_vpn', '0');

        (new SendVpnWeeklyReminderJob)->handle(app(TelegramNotifier::class));
        Queue::assertNothingPushed();
    }
}
