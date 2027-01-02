<?php

namespace App\Services\Whatsapp;

use App\Enums\InvoiceStatus;
use App\Enums\WhatsappMessageType;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Outage;
use App\Models\Payment;
use App\Models\WhatsappMessage;
use App\Services\Billing\ProrataCalculator;
use App\Services\Chat\CustomerTelegramChannel;
use App\Services\Messaging\MessageTemplates;
use App\Services\Settings\SettingService;
use Carbon\CarbonImmutable;
use Carbon\CarbonInterface;

/**
 * Pesan otomatis ke pelanggan: invoice, pengingat, bukti bayar, isolir, aktif kembali, janji bayar, dan gangguan.
 * Teks diambil dari MessageTemplates (bawaan atau hasil suntingan Owner); kelas ini mengisi variabelnya dan mengirim
 * ke WhatsApp dan/atau Telegram sesuai pengaturan.
 */
class CustomerNotifier
{
    /**
     * Pesan yang dapat memuat peringatan isolir otomatis.
     */
    private const ISOLATION_WARNING_TEMPLATES = ['invoice_issued', 'invoice_reminder', 'invoice_due_today', 'extension_granted', 'extension_ending'];

    public function __construct(
        private readonly WhatsappNotificationService $whatsapp,
        private readonly SettingService $settings,
        private readonly VpnNotifier $vpn,
        private readonly MitraNotifier $mitra,
        private readonly CustomerTelegramChannel $telegram,
        private readonly MessageTemplates $templates,
        private readonly ProrataCalculator $prorata,
    ) {}

    public function welcome(Customer $customer): void
    {
        $this->send($customer, 'welcome', [...$this->base($customer), 'info_tagihan' => $this->billingPreview($customer)]);
    }

    /**
     * Ringkasan singkat tagihan pertama (prorata bila mulai di tengah siklus) dan tagihan sesudahnya, dihitung dari data pelanggan.
     * Invoice pertama dibuat penjadwal pukul 08.00, jadi terbit hari ini bila pelanggan didaftarkan sebelum jam itu.
     */
    private function billingPreview(Customer $customer): string
    {
        $package = $customer->package;

        if ($package === null || $customer->installed_at === null) {
            return '';
        }

        $price = $package->price;
        $today = CarbonImmutable::today();
        $day = CarbonImmutable::parse($customer->installed_at)->startOfDay()->max($today);
        [$cycleStart, $cycleEnd] = $this->prorata->cycleContaining($customer->billing_day, $day);
        $installed = CarbonImmutable::parse($customer->installed_at)->startOfDay();
        $postpaid = $this->isPostpaid();
        $billingDate = $cycleEnd->addDay();
        $issue = $postpaid ? $billingDate->subDays($this->issueLeadDays())->max($today) : ($day->equalTo($today) && now()->hour >= 8 ? $day->addDay() : $day);
        $due = ($postpaid ? $billingDate : $issue)->addDays($customer->due_days);

        $first = $installed->greaterThan($cycleStart)
            ? $this->prorata->calculate($price, $installed, $cycleStart, $cycleEnd)
            : null;

        $firstLine = $first
            ? "• Tagihan pertama (prorata {$first['days']}/{$first['period_days']} hari): {$this->rupiah($first['amount'])}, terbit {$this->date($issue)}, jatuh tempo {$this->date($due)}."
            : "• Tagihan pertama: {$this->rupiah($price)} (1 bulan penuh), terbit {$this->date($issue)}, jatuh tempo {$this->date($due)}.";

        return implode("\n", [
            'Info tagihan:',
            $firstLine,
            "• Selanjutnya {$this->rupiah($price)}/bulan, terbit tiap tanggal {$customer->billing_day}.",
        ]);
    }

    public function invoiceIssued(Invoice $invoice): void
    {
        if ($invoice->vpn_account_id !== null) {
            $this->vpn->invoiceIssued($invoice);

            return;
        }

        if ($invoice->mitra_id !== null) {
            $this->mitra->invoiceIssued($invoice);

            return;
        }

        $customer = $invoice->customer;

        $this->send($customer, 'invoice_issued', $this->invoiceIssuedVariables($invoice, $customer));
    }

    /**
     * @return array<string, string>
     */
    private function invoiceIssuedVariables(Invoice $invoice, Customer $customer): array
    {
        return [
            ...$this->base($customer),
            'periode_mulai' => $this->date($invoice->period_start),
            'periode_selesai' => $this->date($invoice->period_end),
            'no_invoice' => $invoice->invoice_number,
            'total' => $this->rupiah($invoice->total),
            'jatuh_tempo' => $this->date($invoice->due_date),
            'rincian' => $this->invoiceBreakdown($invoice, $customer),
        ];
    }

    /**
     * @return array<string, string>
     */
    private function reminderVariables(Invoice $invoice, Customer $customer): array
    {
        return [
            ...$this->base($customer),
            'no_invoice' => $invoice->invoice_number,
            'sisa' => $this->rupiah($invoice->total - $invoice->amount_paid),
            'jatuh_tempo' => $this->date($invoice->due_date),
        ];
    }

    /**
     * Jenis pesan yang bisa dikirim manual oleh admin, dengan template yang dipakainya.
     */
    public const MANUAL_KINDS = ['invoice', 'reminder', 'isolated', 'reopened'];

    /**
     * Kirim satu pesan template ke WhatsApp pelanggan atas permintaan admin: langsung (tanpa jeda acak), tanpa melihat
     * saklar notifikasi otomatis, dan hanya lewat WhatsApp. $invoice wajib untuk jenis invoice dan reminder.
     */
    public function manual(Customer $customer, string $kind, ?Invoice $invoice = null): WhatsappMessage
    {
        [$templateKey, $variables] = match ($kind) {
            'invoice' => ['invoice_issued', $this->invoiceIssuedVariables($invoice, $customer)],
            'reminder' => ['invoice_reminder', $this->reminderVariables($invoice, $customer)],
            'isolated' => ['isolated', $this->base($customer)],
            'reopened' => ['reopened', $this->base($customer)],
        };

        return $this->whatsapp->queue($customer->whatsapp, $this->templates->definition($templateKey)['type'], $this->render($customer, $templateKey, $variables), $customer, immediate: true);
    }

    /**
     * Kirim teks bebas ke WhatsApp pelanggan atas permintaan admin (langsung, tanpa jeda acak).
     */
    public function manualText(Customer $customer, string $text): WhatsappMessage
    {
        return $this->whatsapp->queue($customer->whatsapp, WhatsappMessageType::Chat, $text, $customer, immediate: true);
    }

    public function invoiceReminder(Invoice $invoice): void
    {
        if ($invoice->vpn_account_id !== null) {
            $this->vpn->invoiceReminder($invoice);

            return;
        }

        $customer = $invoice->customer;

        $this->send($customer, 'invoice_reminder', $this->reminderVariables($invoice, $customer));
    }

    public function invoiceDueToday(Invoice $invoice): void
    {
        $customer = $invoice->customer;

        $this->send($customer, 'invoice_due_today', [
            ...$this->base($customer),
            'no_invoice' => $invoice->invoice_number,
            'sisa' => $this->rupiah(max(0, $invoice->total - $invoice->amount_paid)),
            'jatuh_tempo' => $this->date($invoice->due_date),
        ]);
    }

    public function paymentReceived(Payment $payment): void
    {
        $invoice = $payment->invoice;

        if ($invoice->vpn_account_id !== null) {
            $this->vpn->paymentReceived($payment);

            return;
        }

        if ($invoice->mitra_id !== null) {
            $this->mitra->paymentReceived($payment);

            return;
        }

        $this->send($invoice->customer, 'payment_received', $this->paymentReceivedVariables($payment));
    }

    /**
     * Kirim ulang bukti bayar ke WhatsApp pelanggan atas permintaan admin: langsung (tanpa jeda acak), tanpa melihat saklar
     * notifikasi otomatis, dan hanya lewat WhatsApp. Isinya sama dengan bukti bayar otomatis.
     */
    public function manualPaymentReceipt(Customer $customer, Payment $payment): WhatsappMessage
    {
        return $this->whatsapp->queue($customer->whatsapp, $this->templates->definition('payment_received')['type'], $this->templates->render('payment_received', $this->paymentReceivedVariables($payment)), $customer, immediate: true);
    }

    /**
     * @return array<string, string>
     */
    private function paymentReceivedVariables(Payment $payment): array
    {
        $invoice = $payment->invoice;
        $customer = $invoice->customer;
        $remaining = max(0, $invoice->total - $invoice->amount_paid);

        return [
            ...$this->base($customer),
            'jumlah' => $this->rupiah($payment->amount),
            'no_invoice' => $invoice->invoice_number,
            'waktu' => $payment->paid_at->format('d/m/Y H:i'),
            'status_tagihan' => $invoice->status === InvoiceStatus::Paid ? 'Status tagihan: LUNAS.' : "Sisa tagihan: {$this->rupiah($remaining)}.",
            'referensi' => (string) $payment->merchant_ref,
        ];
    }

    public function isolated(Customer $customer): void
    {
        $this->send($customer, 'isolated', $this->base($customer));
    }

    public function reopened(Customer $customer): void
    {
        $this->send($customer, 'reopened', $this->base($customer));
    }

    public function extensionGranted(Customer $customer, CarbonInterface $until, int $outstanding): void
    {
        $this->send($customer, 'extension_granted', [...$this->base($customer), 'sampai_tanggal' => $this->date($until), 'total' => $this->rupiah($outstanding)]);
    }

    public function extensionEnding(Customer $customer, int $outstanding): void
    {
        $this->send($customer, 'extension_ending', [...$this->base($customer), 'total' => $this->rupiah($outstanding)]);
    }

    public function outage(Customer $customer, Outage $outage): void
    {
        $this->send($customer, 'outage', [...$this->base($customer), 'pesan' => $outage->message]);
    }

    public function outageResolved(Customer $customer, Outage $outage): void
    {
        $this->send($customer, 'outage_resolved', [...$this->base($customer), 'judul' => $outage->title]);
    }

    /**
     * Kode OTP login portal pelanggan; dikirim ke nomor WhatsApp yang sedang masuk (sudah dicocokkan dengan data pelanggan).
     * Teksnya tidak bisa disunting dan tidak ada saklar yang mematikannya.
     */
    public function loginCode(string $phone, string $code, int $ttlMinutes): void
    {
        $this->whatsapp->queue($phone, WhatsappMessageType::AccountSecurity, $this->templates->render('login_code', ['perusahaan' => $this->company(), 'kode' => $code, 'menit' => $ttlMinutes]));
    }

    /**
     * Variabel yang dimiliki setiap pesan ke pelanggan.
     *
     * @return array<string, string>
     */
    private function base(Customer $customer): array
    {
        return [
            'nama' => $customer->name,
            'perusahaan' => $this->company(),
            'kode_pelanggan' => $customer->customer_code,
            'link_bayar' => $this->portalUrl($customer),
            'link_portal' => route('portal.login'),
        ];
    }

    /**
     * Isi pesan tagihan dan pengingat; pelanggan dengan bypass isolir tidak menerima kalimat ancaman isolir.
     *
     * @param  array<string, scalar|null>  $variables
     */
    private function render(Customer $customer, string $templateKey, array $variables): string
    {
        return $customer->is_isolation_bypassed && in_array($templateKey, self::ISOLATION_WARNING_TEMPLATES, true)
            ? $this->templates->renderWithoutIsolationWarning($templateKey, $variables)
            : $this->templates->render($templateKey, $variables);
    }

    /**
     * Kirim ke WhatsApp dan/atau Telegram (bila pelanggan menautkannya sesuai pengaturan pengiriman).
     * Salinan Telegram diberi ikon sesuai fungsi pesan; WhatsApp tetap teks apa adanya.
     *
     * @param  array<string, scalar|null>  $variables
     */
    private function send(Customer $customer, string $templateKey, array $variables): void
    {
        $template = $this->templates->definition($templateKey);

        // Saklar per jenis pesan (Pengaturan → Notifikasi & Webhook); berlaku untuk WhatsApp dan Telegram sekaligus.
        if ($template['topic'] !== null && $this->settings->get('notify', $template['topic']) === '0') {
            return;
        }

        $body = $this->render($customer, $templateKey, $variables);
        $telegramSent = $this->telegram->send($customer, "{$template['icon']} {$body}", $template['type']);

        // Pelanggan hasil migrasi bisa belum punya nomor WhatsApp; bila Telegram diutamakan dan sudah terkirim, WhatsApp dilewati.
        if (blank($customer->whatsapp) || ($telegramSent && $this->telegram->prefersTelegram())) {
            return;
        }

        $this->whatsapp->queue($customer->whatsapp, $template['type'], $body, $customer, immediate: $template['immediate'] ?? false);
    }

    /**
     * Rincian tagihan: perhitungan prorata untuk tagihan pertama, tunggakan sebelumnya, dan kapan tagihan berikutnya terbit.
     */
    private function invoiceBreakdown(Invoice $invoice, Customer $customer): string
    {
        $package = $customer->package;
        $monthly = $package?->price ?? $invoice->total;
        $lines = ['Rincian tagihan:'];

        if ($package !== null) {
            $lines[] = "• Paket: {$package->name} ({$this->rupiah($monthly)}/bulan)";
        }

        if ($invoice->is_prorated && $invoice->prorata_days && $invoice->period_days) {
            $lines[] = "• Layanan aktif sejak {$this->date($invoice->period_start)}, jadi ditagih {$invoice->prorata_days} dari {$invoice->period_days} hari (prorata bulan pertama).";
            $lines[] = "• Perhitungan: {$this->rupiah($monthly)} × {$invoice->prorata_days}/{$invoice->period_days} = {$this->rupiah($invoice->total)}";
        } else {
            $lines[] = "• Periode: {$this->date($invoice->period_start)} s.d. {$this->date($invoice->period_end)}";
            $lines[] = "• Biaya bulan ini: {$this->rupiah($invoice->total)}";
        }

        $arrears = Invoice::query()
            ->where('customer_id', $invoice->customer_id)
            ->whereKeyNot($invoice->id)
            ->whereIn('status', [InvoiceStatus::Unpaid, InvoiceStatus::Partial])
            ->get(['total', 'amount_paid']);

        if ($arrears->isNotEmpty()) {
            $lines[] = "• Tunggakan sebelumnya: {$this->rupiah((int) $arrears->sum(fn (Invoice $item): int => $item->total - $item->amount_paid))} ({$arrears->count()} tagihan)";
        }

        $afterPeriod = CarbonImmutable::parse($invoice->period_end)->addDay();
        $next = $this->isPostpaid()
            ? $this->prorata->cycleContaining($customer->billing_day, $afterPeriod)[1]->addDay()->subDays($this->issueLeadDays())
            : $afterPeriod;
        $nextAmount = $invoice->is_prorated ? ' Mulai tagihan berikutnya, biaya penuh '.$this->rupiah($monthly).' per bulan.' : '';
        $lines[] = "• Tagihan berikutnya terbit {$this->date($next)}.{$nextAmount}";

        return implode("\n", $lines);
    }

    private function isPostpaid(): bool
    {
        return $this->settings->get('billing', 'mode') !== 'prepaid';
    }

    /**
     * Berapa hari sebelum tanggal tagihan invoice diterbitkan (hanya mode bayar di akhir).
     */
    private function issueLeadDays(): int
    {
        return $this->isPostpaid() ? max(0, (int) $this->settings->get('billing', 'issue_days_before')) : 0;
    }

    private function portalUrl(Customer $customer): string
    {
        return route('isolir.show', $customer->customer_code);
    }

    private function company(): string
    {
        return (string) $this->settings->get('company', 'name');
    }

    private function rupiah(int $amount): string
    {
        return 'Rp '.number_format($amount, 0, ',', '.');
    }

    private function date(CarbonInterface $date): string
    {
        return $date->format('d/m/Y');
    }
}
