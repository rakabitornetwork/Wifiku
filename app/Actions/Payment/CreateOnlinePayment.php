<?php

namespace App\Actions\Payment;

use App\Drivers\Payment\Data\TransactionRequest;
use App\Drivers\Payment\Exceptions\PaymentGatewayException;
use App\Drivers\Payment\PaymentGatewayManager;
use App\Enums\InvoiceStatus;
use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Payment;
use App\Services\Settings\SettingService;
use Illuminate\Validation\ValidationException;

class CreateOnlinePayment
{
    private const EXPIRES_IN_MINUTES = 1440;

    public function __construct(private readonly PaymentGatewayManager $gateways, private readonly SettingService $settings) {}

    /**
     * Buat transaksi QRIS/VA untuk sisa tagihan invoice di gateway aktif.
     * Transaksi pending yang masih berlaku untuk channel dan nominal yang sama dipakai ulang
     * agar pelanggan yang menekan "Bayar" berkali-kali tidak membuat banyak tagihan di gateway.
     */
    public function handle(Invoice $invoice, string $channel): Payment
    {
        // Uang pelanggan mitra diterima tunai oleh mitra; jangan sampai masuk ke rekening gateway perusahaan.
        // Pemilik dibaca langsung dari database (bukan relasi yang mungkin sudah dimuat) karena ini satu-satunya penjaga di server.
        if ($invoice->customer_id !== null && Customer::withTrashed()->whereKey($invoice->customer_id)->whereNotNull('mitra_id')->exists()) {
            throw ValidationException::withMessages(['invoice_number' => 'Pelanggan ini membayar tunai melalui mitra.']);
        }

        $outstanding = $invoice->total - $invoice->amount_paid;

        if (in_array($invoice->status, [InvoiceStatus::Paid, InvoiceStatus::Cancelled], true) || $outstanding <= 0) {
            throw ValidationException::withMessages(['invoice_number' => 'Invoice ini sudah lunas.']);
        }

        $gateway = $this->gateways->activeGateway();

        if (! in_array($channel, $gateway->enabled_channels ?? [], true)) {
            throw ValidationException::withMessages(['channel' => 'Metode pembayaran tidak tersedia.']);
        }

        $reusable = $invoice->payments()
            ->where('payment_gateway_id', $gateway->id)
            ->where('channel', $channel)
            ->where('status', PaymentStatus::Pending)
            ->where('amount', $outstanding)
            ->whereNotNull('checkout_url')
            ->where('expires_at', '>', now()->addMinutes(10))
            ->latest('id')
            ->first();

        if ($reusable !== null) {
            return $reusable;
        }

        $invoice->loadMissing('customer', 'vpnAccount', 'mitra');
        $customer = $invoice->customer;
        $vpnAccount = $invoice->vpnAccount;
        $mitra = $invoice->mitra;

        // Pembayar: pelanggan (tagihan internet), pemilik akun VPN, atau mitra (biaya akses mitra).
        [$payerName, $payerPhone, $description, $returnUrl, $emailUser] = match (true) {
            $customer !== null => [$customer->name, $customer->whatsapp, 'Tagihan internet ', route('isolir.show', $customer->customer_code), strtolower($customer->customer_code)],
            $vpnAccount !== null => [$vpnAccount->name, $vpnAccount->whatsapp, 'Tagihan VPN Tunnel ', route('vpn-portal.show', $vpnAccount->portal_token), 'vpn'.$vpnAccount->id],
            default => [$mitra->name, $mitra->phone, 'Biaya akses mitra ', route('mitra.billing'), 'mitra'.$mitra->id],
        };

        $payment = Payment::create([
            'invoice_id' => $invoice->id,
            'customer_id' => $customer?->id,
            'payment_gateway_id' => $gateway->id,
            'method' => PaymentMethod::Gateway,
            'channel' => $channel,
            'merchant_ref' => Payment::newReference('INV'.$invoice->id),
            'amount' => $outstanding,
            'status' => PaymentStatus::Pending,
        ]);

        try {
            $result = $this->gateways->driver($gateway)->createTransaction(new TransactionRequest(
                merchantRef: $payment->merchant_ref,
                amount: $outstanding,
                channel: $channel,
                customerName: $payerName,
                // Gateway (mis. Tripay) mewajibkan nomor telepon; pembayar tanpa nomor WhatsApp memakai nomor CS perusahaan.
                customerPhone: $payerPhone ?: preg_replace('/\D+/', '', (string) $this->settings->get('company', 'cs_whatsapp')),
                description: $description.$invoice->invoice_number,
                callbackUrl: route('webhooks.payment', $gateway->driver->value),
                returnUrl: $returnUrl,
                customerEmail: $emailUser.'@'.(parse_url((string) config('app.url'), PHP_URL_HOST) ?: 'pelanggan.local'),
                expiresInMinutes: self::EXPIRES_IN_MINUTES,
            ));
        } catch (PaymentGatewayException $exception) {
            $payment->update(['status' => PaymentStatus::Failed]);

            throw $exception;
        }

        $payment->update([
            'gateway_ref' => $result->gatewayRef,
            'checkout_url' => $result->checkoutUrl,
            'qr_string' => $result->qrString,
            'va_number' => $result->vaNumber,
            'fee' => $result->fee,
            'expires_at' => $result->expiresAt,
        ]);

        return $payment;
    }
}
