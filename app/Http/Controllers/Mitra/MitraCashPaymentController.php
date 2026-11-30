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
     * Mitra mencatat uang tunai yang diterima dari pelanggannya sendiri; invoice milik pihak lain dijawab 404.
     */
    public function store(MitraCashPaymentRequest $request, Invoice $invoice, RecordCashPayment $recordCashPayment): RedirectResponse
    {
        $mitra = $request->user();
        $invoice->load('customer');

        abort_if($invoice->customer_id === null || $invoice->customer?->mitra_id !== $mitra->id, 404);

        $payment = $recordCashPayment->handle($invoice, $request->integer('amount'), $mitra);

        Toast::success('Pembayaran tunai Rp '.number_format($payment->amount, 0, ',', '.').' dicatat untuk '.$invoice->customer->name.'.');

        return back();
    }
}
