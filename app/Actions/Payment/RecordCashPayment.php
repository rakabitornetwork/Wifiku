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

class RecordCashPayment
{
    public function __construct(private readonly ApplyPayment $applyPayment) {}

    /**
     * Catat pembayaran manual di panel admin: tunai di kasir, atau transfer bank yang sudah dikonfirmasi pemiliknya
     * (`$channel` menyimpan nama bank atau catatan transfer). Nominal tidak boleh melebihi sisa tagihan.
     *
     * Pemeriksaan sisa tagihan, pembuatan Payment, dan pembukuannya berjalan dalam satu transaksi dengan invoice dikunci
     * lebih dulu, sehingga dua ketukan bersamaan tidak bisa sama-sama lolos pemeriksaan dan melunasi invoice dua kali.
     * Di SQLite transaksi dibuka dengan `BEGIN IMMEDIATE` (config `database.connections.sqlite.transaction_mode`),
     * jadi kunci tulis sudah dipegang sejak awal dan pembacaan sisa tagihan tidak bisa basi.
     *
     * Urutan kunci aman terhadap ApplyPayment/VoidCashPayment (Payment lalu Invoice): Payment yang dikunci ApplyPayment
     * di sini baru dibuat di dalam transaksi ini, jadi tidak mungkin sedang dipegang proses lain.
     * Efek samping ApplyPayment (WhatsApp, buka isolir, perpanjangan akses) ditunda sampai transaksi ini commit.
     *
     * @throws ValidationException bila invoice sudah lunas/dibatalkan atau nominal melebihi sisa tagihan (kunci `amount`).
     */
    public function handle(Invoice $invoice, int $amount, User $cashier, PaymentMethod $method = PaymentMethod::Cash, ?string $channel = null): Payment
    {
        if (! in_array($method, [PaymentMethod::Cash, PaymentMethod::Transfer], true)) {
            throw ValidationException::withMessages(['method' => 'Metode pembayaran manual hanya tunai atau transfer.']);
        }

        $label = $method === PaymentMethod::Transfer ? 'transfer' : 'tunai';

        $payment = DB::transaction(function () use ($invoice, $amount, $cashier, $method, $channel, $label): Payment {
            $locked = Invoice::whereKey($invoice->id)->lockForUpdate()->firstOrFail();
            $outstanding = $locked->total - $locked->amount_paid;

            if (in_array($locked->status, [InvoiceStatus::Paid, InvoiceStatus::Cancelled], true) || $outstanding <= 0) {
                throw ValidationException::withMessages(['amount' => 'Invoice ini sudah lunas atau dibatalkan.']);
            }

            if ($amount > $outstanding) {
                throw ValidationException::withMessages(['amount' => 'Nominal melebihi sisa tagihan ('.number_format($outstanding, 0, ',', '.').').']);
            }

            $payment = Payment::create([
                'invoice_id' => $locked->id,
                'customer_id' => $locked->customer_id,
                'method' => $method,
                'channel' => filled($channel) ? mb_substr(trim($channel), 0, 50) : null,
                'merchant_ref' => Payment::newReference($method === PaymentMethod::Transfer ? 'TRF' : 'CASH'),
                'amount' => $amount,
                'status' => PaymentStatus::Pending,
                'received_by' => $cashier->id,
                'mitra_id' => $locked->customer?->mitra_id,
            ]);

            $this->applyPayment->handle($payment);

            activity('Pembayaran')
                ->performedOn($locked)
                ->causedBy($cashier)
                ->withProperties(['invoice' => $locked->invoice_number, 'amount' => $amount, 'merchant_ref' => $payment->merchant_ref, 'method' => $method->value, 'channel' => $payment->channel])
                ->log("Pembayaran {$label} Rp ".number_format($amount, 0, ',', '.').' dicatat untuk '.$locked->invoice_number);

            return $payment;
        });

        return $payment->refresh();
    }
}
