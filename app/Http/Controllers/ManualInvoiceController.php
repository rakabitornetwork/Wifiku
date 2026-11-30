<?php

namespace App\Http\Controllers;

use App\Actions\Customer\CreateManualInvoice;
use App\Http\Requests\ManualInvoiceRequest;
use App\Models\Customer;
use App\Services\Billing\InvoiceGeneratorService;
use App\Support\Toast;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;

class ManualInvoiceController extends Controller
{
    /**
     * Isian awal dialog: siklus yang akan ditagih menurut mode penagihan, jatuh tempo bawaan, dan harga paket.
     */
    public function defaults(Customer $customer, InvoiceGeneratorService $generator): JsonResponse
    {
        $customer->loadMissing('package');
        $today = CarbonImmutable::today();
        [$start, $end] = $generator->billableCycle($customer->billing_day, $today);

        return response()->json([
            'status' => $customer->status->value,
            'package' => $customer->package?->name,
            'period_start' => $start->toDateString(),
            'period_end' => $end->toDateString(),
            'due_date' => ($generator->isPostpaid() ? $today->max($end->addDay()) : $today)->addDays($customer->due_days)->toDateString(),
            'amount' => $customer->package?->price ?? 0,
            'existing' => $generator->existingFor($customer, $end)?->invoice_number,
            'under_promise' => $customer->promise_to_pay_until !== null && $customer->promise_to_pay_until->greaterThanOrEqualTo($today),
        ]);
    }

    public function store(ManualInvoiceRequest $request, Customer $customer, CreateManualInvoice $create): RedirectResponse
    {
        $data = $request->validated();

        $result = $create->handle(
            $customer,
            CarbonImmutable::parse($data['period_start']),
            CarbonImmutable::parse($data['period_end']),
            CarbonImmutable::parse($data['due_date']),
            isset($data['amount']) ? (int) $data['amount'] : null,
            $request->user(),
        );

        $number = $result['invoice']->invoice_number;

        Toast::success($result['isolating']
            ? "Tagihan {$number} dibuat. Jatuh tempo sudah lewat, jadi {$customer->name} sedang diisolir dan pesan isolir dikirim."
            : "Tagihan {$number} dibuat untuk {$customer->name}.");

        return back();
    }
}
