<?php

namespace App\Http\Controllers;

use App\Actions\Invoice\ApplyInvoiceDiscount;
use App\Actions\Payment\RecordCashPayment;
use App\Enums\DiscountType;
use App\Enums\PaymentMethod;
use App\Models\Invoice;
use App\Models\Payment;
use App\Support\Toast;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class InvoicePaymentController extends Controller
{
    /**
     * Pembayaran manual di panel admin: tunai di kasir atau transfer bank yang sudah dikonfirmasi pemilik. Boleh disertai diskon
     * (persen atau nominal) yang ditetapkan lebih dulu; bila pembayarannya ditolak, diskon ikut dibatalkan.
     */
    public function store(Request $request, Invoice $invoice, RecordCashPayment $recordCashPayment, ApplyInvoiceDiscount $applyDiscount): RedirectResponse
    {
        $validated = $request->validate([
            'amount' => ['required', 'integer', 'min:1'],
            'method' => ['nullable', Rule::in([PaymentMethod::Cash->value, PaymentMethod::Transfer->value])],
            'channel' => ['nullable', 'string', 'max:50'],
        ] + ApplyInvoiceDiscount::rules($request->input('discount_type')));

        $method = PaymentMethod::from($validated['method'] ?? PaymentMethod::Cash->value);

        $payment = DB::transaction(function () use ($invoice, $validated, $request, $method, $recordCashPayment, $applyDiscount): Payment {
            if (isset($validated['discount_value'])) {
                $applyDiscount->handle($invoice, DiscountType::from($validated['discount_type']), $validated['discount_value'], $validated['discount_reason'] ?? null, $request->user());
            }

            return $recordCashPayment->handle($invoice, (int) $validated['amount'], $request->user(), $method, $validated['channel'] ?? null);
        });

        Toast::success('Pembayaran '.($method === PaymentMethod::Transfer ? 'transfer' : 'tunai')." {$payment->merchant_ref} dicatat.");

        return back();
    }
}
