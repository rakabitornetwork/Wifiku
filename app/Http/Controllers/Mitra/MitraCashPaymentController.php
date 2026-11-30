<?php

namespace App\Http\Controllers\Mitra;

use App\Actions\Payment\RecordCashPayment;
use App\Http\Controllers\Controller;
use App\Http\Requests\MitraCashPaymentRequest;
use App\Models\Invoice;
use App\Support\Toast;
use Illuminate\Http\RedirectResponse;

class MitraCashPaymentController extends Controller
{
    /**
     * Mitra mencatat uang tunai yang diterima dari pelanggannya sendiri; invoice milik pihak lain sudah dijawab 404
     * oleh MitraCashPaymentRequest sebelum validasi.
     */
    public function store(MitraCashPaymentRequest $request, Invoice $invoice, RecordCashPayment $recordCashPayment): RedirectResponse
    {
        $payment = $recordCashPayment->handle($invoice, $request->integer('amount'), $request->user());

        Toast::success('Pembayaran tunai Rp '.number_format($payment->amount, 0, ',', '.').' dicatat untuk '.$invoice->customer->name.'.');

        return back();
    }
}
