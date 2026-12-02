<?php

namespace App\Actions\Payment;

use App\Enums\InvoiceStatus;
use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class VoidCashPayment
{
    /**
     * Batalkan pembayaran manual (tunai atau transfer) yang salah catat dan buka kembali invoice-nya.
     * Tidak mengisolir ulang pelanggan dan tidak memundurkan masa akses mitra.
     */
    public function handle(Payment $payment, User $owner, string $reason): void
    {
        $invoice = DB::transaction(function () use ($payment): Invoice {
            $locked = Payment::whereKey($payment->id)->lockForUpdate()->firstOrFail();

            if (! in_array($locked->method, [PaymentMethod::Cash, PaymentMethod::Transfer], true) || $locked->status !== PaymentStatus::Paid) {
                throw ValidationException::withMessages(['payment' => 'Hanya pembayaran manual (tunai atau transfer) yang sudah lunas yang bisa dibatalkan.']);
            }

            $invoice = Invoice::whereKey($locked->invoice_id)->lockForUpdate()->firstOrFail();
            $amountPaid = max(0, $invoice->amount_paid - $locked->amount);

            $locked->update(['status' => PaymentStatus::Voided]);
            $invoice->update([
                'amount_paid' => $amountPaid,
                'status' => $amountPaid === 0 ? InvoiceStatus::Unpaid : InvoiceStatus::Partial,
                'paid_at' => null,
            ]);

            $payment->setRawAttributes($locked->getAttributes(), true);

            return $invoice;
        });

        activity('Pembayaran')
            ->performedOn($invoice)
            ->causedBy($owner)
            ->withProperties(['invoice' => $invoice->invoice_number, 'amount' => $payment->amount, 'merchant_ref' => $payment->merchant_ref, 'reason' => $reason])
            ->log('Pembayaran '.($payment->method === PaymentMethod::Transfer ? 'transfer' : 'tunai').' Rp '.number_format($payment->amount, 0, ',', '.').' dibatalkan untuk '.$invoice->invoice_number);
    }
}
