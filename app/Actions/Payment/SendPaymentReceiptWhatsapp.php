<?php

namespace App\Actions\Payment;

use App\Enums\PaymentStatus;
use App\Models\Payment;
use App\Models\User;
use App\Models\WhatsappMessage;
use App\Services\Whatsapp\CustomerNotifier;
use App\Services\Whatsapp\EvolutionApiClient;
use Illuminate\Validation\ValidationException;

/**
 * Mengirim ulang bukti bayar satu pembayaran ke WhatsApp pelanggan atas permintaan admin (mis. pesan otomatis tertahan
 * atau pelanggan minta lagi). Ditolak dengan pesan jelas bila gateway WhatsApp tidak aktif, supaya tidak ada pesan
 * yang hanya tercatat gagal.
 */
class SendPaymentReceiptWhatsapp
{
    public function __construct(
        private readonly CustomerNotifier $notifier,
        private readonly EvolutionApiClient $client,
    ) {}

    /**
     * @throws ValidationException
     */
    public function handle(Payment $payment, User $actor): WhatsappMessage
    {
        $payment->loadMissing('invoice.customer');
        $customer = $payment->invoice->customer;

        if ($customer === null) {
            throw ValidationException::withMessages(['payment_id' => 'Bukti bayar WhatsApp hanya untuk invoice pelanggan.']);
        }

        if ($payment->status !== PaymentStatus::Paid) {
            throw ValidationException::withMessages(['payment_id' => 'Pembayaran ini belum berstatus lunas.']);
        }

        if (! $this->client->isConfigured()) {
            throw ValidationException::withMessages(['payment_id' => 'WhatsApp belum aktif atau belum dikonfigurasi di Pengaturan.']);
        }

        if (blank($customer->whatsapp)) {
            throw ValidationException::withMessages(['payment_id' => "{$customer->name} belum punya nomor WhatsApp."]);
        }

        $message = $this->notifier->manualPaymentReceipt($customer, $payment);

        activity('Pesan')->causedBy($actor)->performedOn($payment->invoice)
            ->withProperties(['pelanggan' => $customer->customer_code, 'jenis' => 'bukti_bayar', 'invoice' => $payment->invoice->invoice_number, 'merchant_ref' => $payment->merchant_ref])
            ->log("Kirim WhatsApp manual (bukti bayar {$payment->merchant_ref}) ke {$customer->name} ({$customer->customer_code})");

        return $message;
    }
}
