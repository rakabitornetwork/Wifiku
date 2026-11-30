<?php

namespace App\Services\Whatsapp;

use App\Enums\WhatsappMessageType;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\User;
use App\Services\Settings\SettingService;
use Carbon\CarbonInterface;

/**
 * Pesan WhatsApp untuk Mitra Penagih tentang biaya akses: tagihan terbit, bukti bayar, dan masa akses diperpanjang.
 * Dikirim ke nomor WhatsApp akun mitra (`users.phone`).
 */
class MitraNotifier
{
    public function __construct(
        private readonly WhatsappNotificationService $whatsapp,
        private readonly SettingService $settings,
    ) {}

    public function invoiceIssued(Invoice $invoice): void
    {
        $mitra = $invoice->mitra;

        $this->send($mitra, WhatsappMessageType::Invoice, implode("\n", [
            "Halo {$mitra->name},",
            '',
            ($mitra->mitra_access_until === null ? 'Tagihan aktivasi' : 'Tagihan perpanjangan')." biaya akses mitra {$this->company()} periode {$this->date($invoice->period_start)} s.d. {$this->date($invoice->period_end)} sudah terbit.",
            "No. invoice: {$invoice->invoice_number}",
            "Total: {$this->rupiah($invoice->total)}",
            "Jatuh tempo: {$this->date($invoice->due_date)}",
            '',
            "Bayar online (QRIS/VA): {$this->billingUrl()}",
            'Terima kasih.',
        ]));
    }

    public function paymentReceived(Payment $payment): void
    {
        $invoice = $payment->invoice;
        $remaining = max(0, $invoice->total - $invoice->amount_paid);

        $this->send($invoice->mitra, WhatsappMessageType::Receipt, implode("\n", [
            "Halo {$invoice->mitra->name},",
            '',
            "Pembayaran {$this->rupiah($payment->amount)} untuk {$invoice->invoice_number} telah kami terima pada {$payment->paid_at->format('d/m/Y H:i')}.",
            $remaining === 0 ? 'Status tagihan: LUNAS.' : "Sisa tagihan: {$this->rupiah($remaining)}.",
            "Ref: {$payment->merchant_ref}",
            'Terima kasih.',
        ]));
    }

    public function accessExtended(User $mitra): void
    {
        $this->send($mitra, WhatsappMessageType::Receipt, implode("\n", [
            "Halo {$mitra->name},",
            '',
            "Akses mitra {$this->company()} Anda aktif sampai {$this->date($mitra->mitra_access_until)}.",
            "Rincian tagihan akses: {$this->billingUrl()}",
            'Terima kasih.',
        ]));
    }

    private function send(?User $mitra, WhatsappMessageType $type, string $body): void
    {
        if ($mitra === null || blank($mitra->phone)) {
            return;
        }

        $this->whatsapp->queue($mitra->phone, $type, $body);
    }

    private function billingUrl(): string
    {
        return route('mitra.billing');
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
