<?php

namespace App\Services\Whatsapp;

use App\Enums\VpnAccountStatus;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\VpnAccount;
use App\Models\VpnMember;
use App\Services\Messaging\MessageTemplates;
use App\Services\Settings\SettingService;
use Carbon\CarbonInterface;

/**
 * Template pesan WhatsApp untuk pembeli layanan VPN Tunnel: tagihan, pengingat, bukti bayar, dan status akun.
 */
class VpnNotifier
{
    public function __construct(
        private readonly WhatsappNotificationService $whatsapp,
        private readonly SettingService $settings,
        private readonly MessageTemplates $templates,
    ) {}

    public function invoiceIssued(Invoice $invoice): void
    {
        $account = $invoice->vpnAccount;

        $this->send($account, 'vpn_invoice_issued', [
            ...$this->base($account),
            'jenis' => $account->status === VpnAccountStatus::Pending ? 'Tagihan aktivasi' : 'Tagihan perpanjangan',
            'periode_mulai' => $this->date($invoice->period_start),
            'periode_selesai' => $this->date($invoice->period_end),
            'no_invoice' => $invoice->invoice_number,
            'total' => $this->rupiah($invoice->total),
            'jatuh_tempo' => $this->date($invoice->due_date),
            'link_bayar' => $this->portalUrl($account),
        ]);
    }

    public function invoiceReminder(Invoice $invoice): void
    {
        $account = $invoice->vpnAccount;

        $this->send($account, 'vpn_invoice_reminder', [
            ...$this->base($account),
            'no_invoice' => $invoice->invoice_number,
            'sisa' => $this->rupiah($invoice->total - $invoice->amount_paid),
            'jatuh_tempo' => $this->date($invoice->due_date),
            'link_bayar' => $this->portalUrl($account),
        ]);
    }

    /**
     * Pengingat pada hari jatuh tempo: tunnel diputus otomatis lewat tengah malam bila belum dibayar.
     */
    public function invoiceDueToday(Invoice $invoice): void
    {
        $account = $invoice->vpnAccount;

        $this->send($account, 'vpn_invoice_due_today', [
            ...$this->base($account),
            'no_invoice' => $invoice->invoice_number,
            'sisa' => $this->rupiah(max(0, $invoice->total - $invoice->amount_paid)),
            'link_bayar' => $this->portalUrl($account),
        ]);
    }

    public function paymentReceived(Payment $payment): void
    {
        $invoice = $payment->invoice;
        $account = $invoice->vpnAccount;
        $remaining = max(0, $invoice->total - $invoice->amount_paid);

        $this->send($account, 'vpn_payment_received', [
            ...$this->base($account),
            'jumlah' => $this->rupiah($payment->amount),
            'no_invoice' => $invoice->invoice_number,
            'waktu' => $payment->paid_at->format('d/m/Y H:i'),
            'status_tagihan' => $remaining === 0 ? 'Status tagihan: LUNAS.' : "Sisa tagihan: {$this->rupiah($remaining)}.",
            'referensi' => $payment->merchant_ref,
        ]);
    }

    public function extended(VpnAccount $account, bool $reopened, bool $firstActivation = false): void
    {
        $key = $firstActivation ? 'vpn_activated' : ($reopened ? 'vpn_reopened' : 'vpn_extended');

        $this->send($account, $key, [
            ...$this->base($account),
            'berlaku_sampai' => $this->date($account->expires_at),
            'link_member' => $this->memberUrl(),
        ]);
    }

    public function suspended(VpnAccount $account): void
    {
        $this->send($account, 'vpn_suspended', [...$this->base($account), 'link_bayar' => $this->portalUrl($account)]);
    }

    /**
     * Pemberitahuan akun dihapus otomatis karena tidak diperpanjang selama satu bulan sejak masa berlakunya habis.
     */
    public function deletedForNonPayment(VpnAccount $account): void
    {
        $this->send($account, 'vpn_deleted', [...$this->base($account), 'link_member' => $this->memberUrl()]);
    }

    /**
     * Tautan reset password dikirim ke WhatsApp yang didaftarkan member (email belum dipakai untuk pengiriman).
     */
    public function passwordReset(VpnMember $member, string $url): void
    {
        $this->queueForMember($member, 'vpn_password_reset', ['link_reset' => $url]);
    }

    public function passwordChanged(VpnMember $member): void
    {
        $this->queueForMember($member, 'vpn_password_changed', []);
    }

    /**
     * @param  array<string, scalar|null>  $variables
     */
    private function queueForMember(VpnMember $member, string $key, array $variables): void
    {
        $this->whatsapp->queue($member->whatsapp, $this->templates->definition($key)['type'], $this->templates->render($key, ['nama' => $member->name, 'perusahaan' => $this->company(), ...$variables]));
    }

    /**
     * @return array<string, string>
     */
    private function base(VpnAccount $account): array
    {
        return ['nama' => $account->name, 'perusahaan' => $this->company(), 'username' => $account->username];
    }

    /**
     * @param  array<string, scalar|null>  $variables
     */
    private function send(VpnAccount $account, string $templateKey, array $variables): void
    {
        if (blank($account->whatsapp)) {
            return;
        }

        $this->whatsapp->queue($account->whatsapp, $this->templates->definition($templateKey)['type'], $this->templates->render($templateKey, $variables));
    }

    private function memberUrl(): string
    {
        return route('vpn-member.dashboard');
    }

    private function portalUrl(VpnAccount $account): string
    {
        return route('vpn-portal.show', $account->portal_token);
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
