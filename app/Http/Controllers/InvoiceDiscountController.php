<?php

namespace App\Http\Controllers;

use App\Actions\Invoice\ApplyInvoiceDiscount;
use App\Enums\DiscountType;
use App\Models\Invoice;
use App\Support\Toast;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Throwable;

class InvoiceDiscountController extends Controller
{
    /**
     * Beri diskon (persen atau nominal Rp) pada satu invoice yang belum lunas.
     */
    public function store(Request $request, Invoice $invoice, ApplyInvoiceDiscount $applyDiscount): RedirectResponse
    {
        $validated = $this->validated($request);

        $invoice = $applyDiscount->handle($invoice, DiscountType::from($validated['type']), $validated['value'], $validated['reason'] ?? null, $request->user());

        Toast::success("Diskon Rp {$this->rupiah($invoice->discount)} ditetapkan untuk {$invoice->invoice_number}; total kini Rp {$this->rupiah($invoice->total)}.");

        return back();
    }

    /**
     * Beri diskon yang sama pada banyak invoice terpilih. Invoice yang tidak memenuhi syarat (sudah lunas, atau diskon
     * melebihi batasnya) dilewati tanpa membatalkan yang lain.
     */
    public function storeMany(Request $request, ApplyInvoiceDiscount $applyDiscount): RedirectResponse
    {
        $validated = $this->validated($request) + $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:'.BulkInvoicePaymentController::MAX_INVOICES],
            'ids.*' => ['integer', 'distinct'],
        ]);

        $type = DiscountType::from($validated['type']);
        $invoices = Invoice::query()->whereIn('id', $validated['ids'])->orderBy('id')->get();
        $applied = 0;
        $skipped = count($validated['ids']) - $invoices->count();

        foreach ($invoices as $invoice) {
            try {
                $applyDiscount->handle($invoice, $type, $validated['value'], $validated['reason'] ?? null, $request->user());
                $applied++;
            } catch (ValidationException) {
                $skipped++;
            } catch (Throwable $exception) {
                report($exception);
                $skipped++;
            }
        }

        $message = "Diskon diterapkan pada {$applied} invoice.";

        if ($skipped > 0) {
            $message .= " {$skipped} dilewati karena sudah lunas, dibatalkan, atau diskon melebihi sisa tagihannya.";
        }

        $applied > 0 ? Toast::success($message) : Toast::error($message);

        return back();
    }

    /**
     * @return array{type: string, value: float|int, reason?: string|null}
     */
    private function validated(Request $request): array
    {
        return $request->validate([
            'type' => ['required', Rule::enum(DiscountType::class)],
            'value' => ['required', 'numeric', 'min:0', $request->input('type') === DiscountType::Percent->value ? 'max:99.99' : 'max:100000000'],
            'reason' => ['nullable', 'string', 'max:150'],
        ]);
    }

    private function rupiah(int $amount): string
    {
        return number_format($amount, 0, ',', '.');
    }
}
