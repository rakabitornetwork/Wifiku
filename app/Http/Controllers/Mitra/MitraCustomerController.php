<?php

namespace App\Http\Controllers\Mitra;

use App\Enums\InvoiceStatus;
use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\Invoice;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class MitraCustomerController extends Controller
{
    /**
     * Daftar pelanggan milik mitra beserta tagihan terbukanya.
     */
    public function index(Request $request): Response
    {
        $search = trim((string) $request->query('search', ''));

        $customers = Customer::query()
            ->ownedBy($request->user())
            ->with([
                'package:id,name',
                'invoices' => fn ($query) => $query
                    ->whereIn('status', [InvoiceStatus::Unpaid, InvoiceStatus::Partial])
                    ->orderBy('due_date'),
            ])
            ->when($search !== '', fn (Builder $query) => $query->where(function (Builder $query) use ($search): void {
                $like = '%'.addcslashes($search, '%_\\').'%';
                $query->where('customers.name', 'like', $like)->orWhere('customers.customer_code', 'like', $like);
            }))
            ->orderBy('customers.name')
            ->paginate(20)
            ->withQueryString()
            ->through(function (Customer $customer): array {
                $open = $customer->invoices->map(fn (Invoice $invoice): array => [
                    'id' => $invoice->id,
                    'invoice_number' => $invoice->invoice_number,
                    'due_date' => $invoice->due_date->toDateString(),
                    'outstanding' => max(0, $invoice->total - $invoice->amount_paid),
                    'is_overdue' => $invoice->due_date->isPast(),
                ]);

                return [
                    'id' => $customer->id,
                    'customer_code' => $customer->customer_code,
                    'name' => $customer->name,
                    'whatsapp' => $customer->whatsapp,
                    'whatsapp_url' => filled($customer->whatsapp) ? 'https://wa.me/'.$customer->whatsapp : null,
                    'status' => $customer->status->value,
                    'package' => $customer->package?->name,
                    'open_invoices' => $open->values(),
                    'outstanding_total' => (int) $open->sum('outstanding'),
                ];
            });

        return Inertia::render('Mitra/Customers', [
            'customers' => $customers,
            'search' => $search,
        ]);
    }
}
