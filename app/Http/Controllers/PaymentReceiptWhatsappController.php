<?php

namespace App\Http\Controllers;

use App\Actions\Payment\SendPaymentReceiptWhatsapp;
use App\Enums\PaymentStatus;
use App\Models\Invoice;
use App\Models\Payment;
use App\Services\Whatsapp\EvolutionApiClient;
use App\Support\Toast;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

class PaymentReceiptWhatsappController extends Controller
{
    /**
     * Data dialog kirim bukti bayar: nomor tujuan, status gateway, dan pembayaran lunas milik invoice (terbaru lebih dulu).
     */
    public function options(Invoice $invoice, EvolutionApiClient $client): JsonResponse
    {
        $invoice->loadMissing('customer:id,name,whatsapp');

        return response()->json([
            'name' => $invoice->customer?->name,
            'phone' => $invoice->customer?->whatsapp,
            'configured' => $client->isConfigured(),
            'payments' => $invoice->payments()
                ->where('status', PaymentStatus::Paid)
                ->orderByDesc('paid_at')
                ->orderByDesc('id')
                ->get()
                ->map(fn (Payment $payment): array => [
                    'id' => $payment->id,
                    'merchant_ref' => $payment->merchant_ref,
                    'method' => $payment->method->value,
                    'channel' => $payment->channel,
                    'amount' => $payment->amount,
                    'paid_at' => $payment->paid_at?->toIso8601String(),
                ]),
        ]);
    }

    public function store(Request $request, Invoice $invoice, SendPaymentReceiptWhatsapp $send): RedirectResponse
    {
        $validated = $request->validate(['payment_id' => ['required', 'integer']]);
        $payment = $invoice->payments()->whereKey($validated['payment_id'])->first();

        if ($payment === null) {
            throw ValidationException::withMessages(['payment_id' => 'Pilih pembayaran milik invoice ini.']);
        }

        try {
            $send->handle($payment, $request->user());
        } catch (ValidationException $exception) {
            Toast::error($exception->validator->errors()->first());

            return back();
        }

        Toast::success('Bukti bayar dikirim ke WhatsApp '.($invoice->customer?->name ?? 'pelanggan').'.');

        return back();
    }
}
