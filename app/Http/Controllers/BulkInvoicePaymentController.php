<?php

namespace App\Http\Controllers;

use App\Actions\Payment\RecordCashPayment;
use App\Enums\PaymentMethod;
use App\Models\Invoice;
use App\Support\Toast;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Throwable;

class BulkInvoicePaymentController extends Controller
{
    public const MAX_INVOICES = 200;

    /**
     * Catat pembayaran tunai/transfer untuk banyak invoice sekaligus, masing-masing lunas penuh sebesar sisa tagihannya.
     * Tiap invoice diproses dalam transaksinya sendiri lewat RecordCashPayment; yang gagal (mis. sudah lunas oleh kasir lain)
     * dilewati tanpa membatalkan yang lain, lalu hasilnya dilaporkan.
     */
    public function store(Request $request, RecordCashPayment $recordCashPayment): RedirectResponse
    {
        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:'.self::MAX_INVOICES],
            'ids.*' => ['integer', 'distinct'],
            'method' => ['required', Rule::in([PaymentMethod::Cash->value, PaymentMethod::Transfer->value])],
            'channel' => ['nullable', 'string', 'max:50'],
        ]);

        $method = PaymentMethod::from($validated['method']);
        $invoices = Invoice::query()->whereIn('id', $validated['ids'])->orderBy('id')->get();
        $paid = 0;
        $paidTotal = 0;
        $skipped = $invoices->count() < count($validated['ids']) ? count($validated['ids']) - $invoices->count() : 0;

        foreach ($invoices as $invoice) {
            $amount = $invoice->total - $invoice->amount_paid;

            try {
                $recordCashPayment->handle($invoice, $amount, $request->user(), $method, $validated['channel'] ?? null);
                $paid++;
                $paidTotal += $amount;
            } catch (ValidationException) {
                $skipped++;
            } catch (Throwable $exception) {
                report($exception);
                $skipped++;
            }
        }

        $label = $method === PaymentMethod::Transfer ? 'transfer' : 'tunai';
        $message = "{$paid} invoice dilunasi lewat {$label} (Rp ".number_format($paidTotal, 0, ',', '.').').';

        if ($skipped > 0) {
            $message .= " {$skipped} dilewati karena sudah lunas, dibatalkan, atau gagal diproses.";
        }

        $paid > 0 ? Toast::success($message) : Toast::error($message);

        return back();
    }
}
