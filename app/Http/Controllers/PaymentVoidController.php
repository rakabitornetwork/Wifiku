<?php

namespace App\Http\Controllers;

use App\Actions\Payment\VoidCashPayment;
use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Models\Invoice;
use App\Models\Payment;
use App\Support\Toast;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class PaymentVoidController extends Controller
{
    /**
     * Daftar pembayaran manual (tunai atau transfer) yang lunas pada sebuah invoice (hanya Owner).
     */
    public function index(Request $request, Invoice $invoice): JsonResponse
    {
        abort_unless($request->user()->hasRole('Owner'), 403);

        return response()->json(
            $invoice->payments()
                ->whereIn('method', [PaymentMethod::Cash, PaymentMethod::Transfer])
                ->where('status', PaymentStatus::Paid)
                ->with('receiver:id,name')
                ->orderBy('id')
                ->get()
                ->map(fn (Payment $payment): array => [
                    'id' => $payment->id,
                    'merchant_ref' => $payment->merchant_ref,
                    'method' => $payment->method->value,
                    'channel' => $payment->channel,
                    'amount' => $payment->amount,
                    'paid_at' => $payment->paid_at?->toIso8601String(),
                    'received_by' => $payment->receiver?->name,
                ])
                ->values()
        );
    }

    /**
     * Batalkan satu pembayaran tunai beserta alasannya (hanya Owner).
     */
    public function store(Request $request, Payment $payment, VoidCashPayment $void): RedirectResponse
    {
        abort_unless($request->user()->hasRole('Owner'), 403);

        $validated = $request->validate(['reason' => ['required', 'string', 'max:255']]);

        try {
            $void->handle($payment, $request->user(), $validated['reason']);
        } catch (ValidationException $exception) {
            Toast::error($exception->validator->errors()->first());

            throw $exception;
        }

        Toast::success("Pembayaran {$payment->merchant_ref} dibatalkan; invoice dibuka kembali.");

        return back();
    }
}
