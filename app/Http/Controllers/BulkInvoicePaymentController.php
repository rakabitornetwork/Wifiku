<?php

namespace App\Http\Controllers;

use App\Actions\Invoice\ApplyInvoiceDiscount;
use App\Actions\Payment\RecordCashPayment;
use App\Enums\DiscountType;
use App\Enums\PaymentMethod;
use App\Models\Invoice;
use App\Support\Toast;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Throwable;

class BulkInvoicePaymentController extends Controller
{
    public const MAX_INVOICES = 200;

    /**
     * Catat pembayaran tunai/transfer untuk banyak invoice sekaligus, masing-masing lunas penuh sebesar sisa tagihannya.
     * Tiap invoice diproses dalam transaksinya sendiri lewat RecordCashPayment; yang gagal (mis. sudah lunas oleh kasir lain)
     * dilewati tanpa membatalkan yang lain, lalu hasilnya dilaporkan. Diskon opsional diterapkan lebih dulu pada tiap invoice dalam transaksi
     * yang sama dengan pembayarannya, jadi invoice yang gagal dibayar tidak meninggalkan diskon.
     */
    public function store(Request $request, RecordCashPayment $recordCashPayment, ApplyInvoiceDiscount $applyDiscount): RedirectResponse
    {
        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:'.self::MAX_INVOICES],
            'ids.*' => ['integer', 'distinct'],
            'method' => ['required', Rule::in([PaymentMethod::Cash->value, PaymentMethod::Transfer->value])],
            'channel' => ['nullable', 'string', 'max:50'],
        ] + ApplyInvoiceDiscount::rules($request->input('discount_type')));

        $method = PaymentMethod::from($validated['method']);
        $invoices = Invoice::query()->whereIn('id', $validated['ids'])->orderBy('id')->get();
        $paid = 0;
        $paidTotal = 0;
        $skipped = $invoices->count() < count($validated['ids']) ? count($validated['ids']) - $invoices->count() : 0;

        foreach ($invoices as $invoice) {
            try {
                $amount = DB::transaction(function () use ($invoice, $validated, $request, $method, $recordCashPayment, $applyDiscount): int {
                    if (isset($validated['discount_value'])) {
                        $invoice = $applyDiscount->handle($invoice, DiscountType::from($validated['discount_type']), $validated['discount_value'], $validated['discount_reason'] ?? null, $request->user());
                    }

                    $amount = $invoice->total - $invoice->amount_paid;
                    $recordCashPayment->handle($invoice, $amount, $request->user(), $method, $validated['channel'] ?? null);

                    return $amount;
                });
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
            $message .= " {$skipped} dilewati karena sudah lunas, dibatalkan, diskon melebihi sisa tagihan, atau gagal diproses.";
        }

        $paid > 0 ? Toast::success($message) : Toast::error($message);

        return back();
    }
}
