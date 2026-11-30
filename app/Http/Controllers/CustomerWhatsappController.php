<?php

namespace App\Http\Controllers;

use App\Actions\Customer\SendManualWhatsapp;
use App\Enums\InvoiceStatus;
use App\Http\Requests\ManualWhatsappRequest;
use App\Models\Customer;
use App\Models\Invoice;
use App\Services\Whatsapp\EvolutionApiClient;
use App\Support\Toast;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Validation\ValidationException;

class CustomerWhatsappController extends Controller
{
    /**
     * Data dialog kirim WhatsApp: nomor tujuan, status gateway, dan invoice yang belum lunas.
     */
    public function options(Customer $customer, EvolutionApiClient $client): JsonResponse
    {
        return response()->json([
            'phone' => $customer->whatsapp,
            'configured' => $client->isConfigured(),
            'status' => $customer->status->value,
            'invoices' => $customer->invoices()
                ->whereIn('status', [InvoiceStatus::Unpaid, InvoiceStatus::Partial])
                ->orderByDesc('due_date')
                ->get(['id', 'invoice_number', 'total', 'amount_paid', 'due_date'])
                ->map(fn (Invoice $invoice): array => [
                    'id' => $invoice->id,
                    'invoice_number' => $invoice->invoice_number,
                    'remaining' => max(0, $invoice->total - $invoice->amount_paid),
                    'due_date' => $invoice->due_date->toDateString(),
                ]),
        ]);
    }

    public function store(ManualWhatsappRequest $request, Customer $customer, SendManualWhatsapp $send): RedirectResponse
    {
        $data = $request->validated();

        try {
            $send->handle($customer, $data['kind'], isset($data['invoice_id']) ? (int) $data['invoice_id'] : null, $data['text'] ?? null, $request->user());
        } catch (ValidationException $exception) {
            Toast::error($exception->validator->errors()->first());

            return back();
        }

        Toast::success("Pesan WhatsApp dikirim ke {$customer->name}.");

        return back();
    }
}
