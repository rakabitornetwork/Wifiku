<?php

namespace App\Http\Controllers;

use App\Actions\Payment\RecordCashPayment;
use App\Enums\PaymentMethod;
use App\Models\Invoice;
use App\Support\Toast;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

class InvoicePaymentController extends Controller
{
    /**
     * Pembayaran manual di panel admin: tunai di kasir atau transfer bank yang sudah dikonfirmasi pemilik.
     */
    public function store(Request $request, Invoice $invoice, RecordCashPayment $recordCashPayment): RedirectResponse
    {
        $validated = $request->validate([
            'amount' => ['required', 'integer', 'min:1'],
            'method' => ['nullable', Rule::in([PaymentMethod::Cash->value, PaymentMethod::Transfer->value])],
            'channel' => ['nullable', 'string', 'max:50'],
        ]);

        $method = PaymentMethod::from($validated['method'] ?? PaymentMethod::Cash->value);
        $payment = $recordCashPayment->handle($invoice, (int) $validated['amount'], $request->user(), $method, $validated['channel'] ?? null);

        Toast::success('Pembayaran '.($method === PaymentMethod::Transfer ? 'transfer' : 'tunai')." {$payment->merchant_ref} dicatat.");

        return back();
    }
}
