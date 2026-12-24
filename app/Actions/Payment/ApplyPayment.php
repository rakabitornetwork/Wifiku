<?php

namespace App\Actions\Payment;

use App\Actions\Mitra\ExtendMitraAccess;
use App\Actions\Vpn\ExtendVpnAccount;
use App\Enums\CustomerStatus;
use App\Enums\InvoiceStatus;
use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Jobs\Network\ReopenCustomerJob;
use App\Models\Invoice;
use App\Models\Payment;
use App\Services\Network\IsolationService;
use App\Services\Whatsapp\CustomerNotifier;
use Illuminate\Support\Facades\DB;

class ApplyPayment
{
    public function __construct(
        private readonly IsolationService $isolation,
        private readonly CustomerNotifier $notifier,
        private readonly ExtendVpnAccount $extendVpnAccount,
        private readonly ExtendMitraAccess $extendMitraAccess,
    ) {}

    /**
     * Tandai pembayaran lunas dan bukukan ke invoice-nya.
     * Idempoten: callback gateway yang dikirim ulang tidak menambah amount_paid dua kali.
     * Pelanggan terisolir dibuka otomatis bila tidak ada lagi tagihan lewat jatuh tempo.
     * Janji Bayar diakhiri bila seluruh tagihan pelanggan sudah lunas.
     *
     * @return bool true bila pembayaran baru saja diterapkan, false bila sudah pernah.
     */
    public function handle(Payment $payment, ?string $gatewayRef = null): bool
    {
        $applied = DB::transaction(function () use ($payment, $gatewayRef): bool {
            $locked = Payment::whereKey($payment->id)->lockForUpdate()->firstOrFail();

            if ($locked->status === PaymentStatus::Paid) {
                return false;
            }

            $invoice = Invoice::whereKey($locked->invoice_id)->lockForUpdate()->firstOrFail();

            $locked->update([
                'status' => PaymentStatus::Paid,
                'paid_at' => $locked->paid_at ?? now(),
                'gateway_ref' => $locked->gateway_ref ?? $gatewayRef,
            ]);

            $amountPaid = $invoice->amount_paid + $locked->amount;
            $isPaid = $amountPaid >= $invoice->total;

            $invoice->update([
                'amount_paid' => $amountPaid,
                'status' => $isPaid ? InvoiceStatus::Paid : InvoiceStatus::Partial,
                'paid_at' => $isPaid ? now() : $invoice->paid_at,
            ]);

            if ($isPaid) {
                $this->endSettledPromise($invoice);
            }

            $payment->setRawAttributes($locked->getAttributes(), true);

            return true;
        });

        if (! $applied) {
            return false;
        }

        // Efek samping (WhatsApp lewat pacer yang memakai cache lock, job buka isolir, perpanjangan VPN/mitra) baru dijalankan
        // setelah transaksi terluar commit. Tanpa transaksi terbuka (webhook) langsung berjalan; bila pemanggil rollback, dibuang.
        DB::afterCommit(fn () => $this->runSideEffects($payment));

        return true;
    }

    /**
     * Akhiri Janji Bayar bila tidak ada lagi tunggakan, agar tidak menunda isolir atau memicu pengingat untuk tagihan berikutnya.
     * Riwayat di payment_extensions tidak diubah.
     */
    private function endSettledPromise(Invoice $invoice): void
    {
        $customer = $invoice->customer;

        if ($customer?->promise_to_pay_until === null) {
            return;
        }

        if ($customer->invoices()->whereIn('status', [InvoiceStatus::Unpaid, InvoiceStatus::Partial])->doesntExist()) {
            $customer->update(['promise_to_pay_until' => null]);
        }
    }

    /**
     * Notifikasi dan tindak lanjut setelah pembayaran terbukukan.
     */
    private function runSideEffects(Payment $payment): void
    {
        $payment->load('invoice.customer', 'invoice.vpnAccount.server', 'invoice.mitra');

        if ($payment->method === PaymentMethod::Gateway) {
            activity('Pembayaran')
                ->performedOn($payment->invoice)
                ->withProperties(['invoice' => $payment->invoice->invoice_number, 'amount' => $payment->amount, 'merchant_ref' => $payment->merchant_ref, 'gateway_ref' => $payment->gateway_ref])
                ->log('Pembayaran online Rp '.number_format($payment->amount, 0, ',', '.').' diterima untuk '.$payment->invoice->invoice_number);
        }

        // Tagihan tanpa pelanggan, tanpa akun VPN, dan tanpa mitra (mis. akunnya dihapus sebelum bayar): uang sudah dibukukan,
        // tetapi tidak ada tujuan notifikasi maupun pembukaan layanan.
        if ($payment->invoice->vpn_account_id === null && $payment->invoice->mitra_id === null && $payment->invoice->customer === null) {
            return;
        }

        $this->notifier->paymentReceived($payment);

        if ($payment->invoice->vpn_account_id !== null) {
            if ($payment->invoice->status === InvoiceStatus::Paid) {
                $this->extendVpnAccount->handle($payment->invoice);
            }

            return;
        }

        // Biaya akses Mitra Penagih: perpanjang masa akses mitra bila lunas; tidak ada layanan pelanggan yang dibuka.
        if ($payment->invoice->mitra_id !== null) {
            if ($payment->invoice->status === InvoiceStatus::Paid) {
                $this->extendMitraAccess->handle($payment->invoice);
            }

            return;
        }

        $customer = $payment->invoice->customer;

        if ($customer->status === CustomerStatus::Isolated && ! $this->isolation->hasOverdueInvoices($customer)) {
            ReopenCustomerJob::dispatch($customer);
        }
    }
}
