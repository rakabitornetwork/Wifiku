<?php

namespace App\Http\Controllers;

use App\Actions\Invoice\DeleteInvoice;
use App\Enums\InvoiceStatus;
use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Jobs\Billing\GenerateMonthlyInvoicesJob;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Router;
use App\Services\Settings\SettingService;
use App\Support\Toast;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Query\Expression;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

class InvoiceController extends Controller
{
    /** Nilai filter bulan untuk menampilkan invoice dari semua bulan. */
    private const ALL_MONTHS = 'all';

    public function index(Request $request): Response
    {
        $invoices = $this->filteredQuery($request)
            ->with(['customer:id,customer_code,name', 'vpnAccount:id,name,username,portal_token', 'mitra:id,name'])
            ->withExists(['payments as has_cash_payments' => fn ($query) => $query->whereIn('method', [PaymentMethod::Cash, PaymentMethod::Transfer])->where('status', PaymentStatus::Paid)])
            ->orderByDesc('issue_date')
            ->orderByDesc('id')
            ->tap(fn ($query) => $this->applySort($query, $this->sortColumns()))
            ->paginate($this->perPage(15))
            ->withQueryString();

        return Inertia::render('Invoices/Index', [
            'invoices' => $invoices,
            'summary' => $this->summary($request),
            'routers' => Router::orderBy('name')->get(['id', 'name']),
            'filters' => [
                'search' => trim((string) $request->query('search')),
                'status' => InvoiceStatus::tryFrom((string) $request->query('status'))?->value ?? '',
                'router' => $request->query('router') ? (string) (int) $request->query('router') : '',
                'month' => $this->selectedMonth($request)?->format('Y-m') ?? self::ALL_MONTHS,
            ],
            'current_month' => now()->format('Y-m'),
        ]);
    }

    /**
     * Ringkasan kartu atas daftar: jumlah dan nilai tagihan per status pada bulan/pencarian/router aktif (filter status sengaja diabaikan
     * agar kartu tetap menampilkan seluruh sebaran). Tagihan batal tidak dihitung.
     * Bagian yang terbawa dari bulan sebelumnya ikut dirinci.
     *
     * @return array{total_count: int, total_amount: int, unpaid_count: int, unpaid_remaining: int, paid_count: int, paid_amount: int, earlier_unpaid_count: int, earlier_unpaid_remaining: int}
     */
    private function summary(Request $request): array
    {
        $row = $this->filteredQuery($request, false)
            ->where('status', '!=', InvoiceStatus::Cancelled)
            ->toBase()
            ->selectRaw('count(*) as total_count, coalesce(sum(total), 0) as total_amount')
            ->selectRaw('coalesce(sum(case when status in (?, ?) then 1 else 0 end), 0) as unpaid_count', [InvoiceStatus::Unpaid->value, InvoiceStatus::Partial->value])
            ->selectRaw('coalesce(sum(case when status in (?, ?) then total - amount_paid else 0 end), 0) as unpaid_remaining', [InvoiceStatus::Unpaid->value, InvoiceStatus::Partial->value])
            ->selectRaw('coalesce(sum(case when status = ? then 1 else 0 end), 0) as paid_count', [InvoiceStatus::Paid->value])
            ->selectRaw('coalesce(sum(amount_paid), 0) as paid_amount')
            ->first();

        $month = $this->selectedMonth($request);
        $earlier = $month === null ? null : $this->filteredQuery($request, false, false)
            ->whereIn('status', [InvoiceStatus::Unpaid, InvoiceStatus::Partial])
            ->where('issue_date', '<', $month->toDateString())
            ->toBase()
            ->selectRaw('count(*) as unpaid_count, coalesce(sum(total - amount_paid), 0) as unpaid_remaining')
            ->first();

        return [
            'total_count' => (int) $row->total_count,
            'total_amount' => (int) $row->total_amount,
            'unpaid_count' => (int) $row->unpaid_count,
            'unpaid_remaining' => (int) $row->unpaid_remaining,
            'paid_count' => (int) $row->paid_count,
            'paid_amount' => (int) $row->paid_amount,
            'earlier_unpaid_count' => (int) $earlier?->unpaid_count,
            'earlier_unpaid_remaining' => (int) $earlier?->unpaid_remaining,
        ];
    }

    /**
     * Semua invoice yang masih bisa dibayar (belum bayar/sebagian) pada filter aktif, lintas halaman, untuk "Pilih semua hasil filter".
     * Dibatasi {@see BulkInvoicePaymentController::MAX_INVOICES} agar sama dengan batas satu kali pencatatan massal.
     */
    public function payableIds(Request $request): JsonResponse
    {
        $query = $this->filteredQuery($request)->whereIn('status', [InvoiceStatus::Unpaid, InvoiceStatus::Partial]);
        $total = (clone $query)->count();

        $items = $query
            ->with(['customer:id,name', 'vpnAccount:id,name', 'mitra:id,name'])
            ->orderBy('id')
            ->limit(BulkInvoicePaymentController::MAX_INVOICES)
            ->get()
            ->map(fn (Invoice $invoice): array => [
                'id' => $invoice->id,
                'invoice_number' => $invoice->invoice_number,
                'name' => $invoice->customer?->name ?? $invoice->mitra?->name ?? $invoice->vpnAccount?->name ?? '-',
                'remaining' => $invoice->total - $invoice->amount_paid,
            ]);

        return response()->json(['items' => $items, 'total' => $total, 'limit' => BulkInvoicePaymentController::MAX_INVOICES]);
    }

    /**
     * Awal bulan yang dipilih: bulan berjalan bila tidak diisi atau tidak valid, null untuk semua bulan.
     */
    private function selectedMonth(Request $request): ?CarbonImmutable
    {
        $month = $request->query('month');

        if ($month === self::ALL_MONTHS) {
            return null;
        }

        return is_string($month) && preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $month) === 1
            ? CarbonImmutable::parse("{$month}-01")
            : CarbonImmutable::now()->startOfMonth();
    }

    /**
     * Invoice lunas masuk bulan pelunasannya. Yang belum lunas tampil sejak bulan terbitnya dan terus terbawa ke bulan
     * berikutnya sampai dilunasi, agar seluruh tagihan yang belum tertagih terlihat. Yang batal hanya di bulan terbitnya.
     *
     * @param  Builder<Invoice>  $query
     */
    private function whereInMonth(Builder $query, CarbonImmutable $month): void
    {
        $start = $month->toDateString();
        $end = $month->addMonth()->toDateString();

        $query->where(fn ($query) => $query
            ->where(fn ($query) => $query
                ->where('status', InvoiceStatus::Paid)
                ->where('paid_at', '>=', $start)
                ->where('paid_at', '<', $end))
            ->orWhere(fn ($query) => $query
                ->whereIn('status', [InvoiceStatus::Unpaid, InvoiceStatus::Partial])
                ->where('issue_date', '<', $end))
            ->orWhere(fn ($query) => $query
                ->where(fn ($query) => $query->where('status', '!=', InvoiceStatus::Paid)->orWhereNull('paid_at'))
                ->where('issue_date', '>=', $start)
                ->where('issue_date', '<', $end)));
    }

    /**
     * Query dasar daftar invoice dengan filter bulan, pencarian, status, dan router (router milik pelanggan; invoice VPN/mitra tidak punya router).
     *
     * @return Builder<Invoice>
     */
    private function filteredQuery(Request $request, bool $withStatus = true, bool $withMonth = true): Builder
    {
        $search = trim((string) $request->query('search'));
        $status = InvoiceStatus::tryFrom((string) $request->query('status'));
        $routerId = (int) $request->query('router');
        $month = $withMonth ? $this->selectedMonth($request) : null;

        return Invoice::query()
            ->when($month, fn ($query) => $this->whereInMonth($query, $month))
            ->when($search !== '', fn ($query) => $query->where(function ($query) use ($search) {
                $query->where('invoice_number', 'like', "%{$search}%")
                    ->orWhereHas('customer', fn ($query) => $query->where('name', 'like', "%{$search}%")->orWhere('customer_code', 'like', "%{$search}%"))
                    ->orWhereHas('mitra', fn ($query) => $query->where('name', 'like', "%{$search}%"))
                    ->orWhereHas('vpnAccount', fn ($query) => $query->where('name', 'like', "%{$search}%")->orWhere('username', 'like', "%{$search}%"));
            }))
            ->when($withStatus && $status, fn ($query) => $query->where('status', $status))
            ->when($routerId > 0, fn ($query) => $query->whereHas('customer', fn ($query) => $query->where('router_id', $routerId)));
    }

    /**
     * Halaman cetak satu invoice (tanpa sidebar), siap print A4 atau simpan PDF lewat dialog cetak browser.
     */
    public function print(Invoice $invoice, SettingService $settings): Response
    {
        return $this->renderPrint($invoice->newCollection([$invoice]), $settings);
    }

    /**
     * Cetak banyak invoice sekaligus (`?ids[]=1&ids[]=2`), dua invoice per lembar A4 pada layout setengah halaman.
     */
    public function printMany(Request $request, SettingService $settings): Response
    {
        $ids = collect($request->validate(['ids' => ['required', 'array', 'min:1', 'max:60'], 'ids.*' => ['integer']])['ids']);

        $invoices = Invoice::query()->whereIn('id', $ids)->orderBy('id')->get();

        abort_if($invoices->isEmpty(), 404);

        return $this->renderPrint($invoices, $settings);
    }

    /**
     * @param  Collection<int, Invoice>  $invoices
     */
    private function renderPrint(Collection $invoices, SettingService $settings): Response
    {
        $invoices->load([
            'items',
            'customer:id,customer_code,name,whatsapp,address,village,package_id',
            'customer.package:id,name',
            'vpnAccount:id,name,username',
            'mitra:id,name,phone',
            'payments' => fn ($query) => $query->where('status', PaymentStatus::Paid)->orderBy('paid_at'),
        ]);

        return Inertia::render('Print/Invoice', [
            'documents' => $invoices->map(fn (Invoice $invoice): array => $this->printDocument($invoice))->values(),
            'company' => [
                'name' => $settings->get('company', 'name', config('app.name')),
                'tagline' => $settings->get('company', 'tagline'),
                'address' => $settings->get('company', 'address'),
                'whatsapp' => $settings->get('company', 'cs_whatsapp'),
                'email' => $settings->get('company', 'email'),
                'bank_accounts' => $this->bankAccounts((string) $settings->get('company', 'bank_accounts')),
            ],
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function printDocument(Invoice $invoice): array
    {
        $billTo = match (true) {
            $invoice->customer !== null => [
                'name' => $invoice->customer->name,
                'code' => $invoice->customer->customer_code,
                'phone' => $invoice->customer->whatsapp,
                'address' => collect([$invoice->customer->address, $invoice->customer->village])->filter()->implode(', '),
                'package' => $invoice->customer->package?->name,
            ],
            $invoice->vpnAccount !== null => ['name' => $invoice->vpnAccount->name, 'code' => $invoice->vpnAccount->username, 'phone' => null, 'address' => null, 'package' => 'Layanan VPN'],
            default => ['name' => $invoice->mitra?->name ?? '-', 'code' => null, 'phone' => $invoice->mitra?->phone, 'address' => null, 'package' => 'Akses Mitra'],
        };

        return [
            'invoice' => $invoice->only(['id', 'invoice_number', 'period_start', 'period_end', 'issue_date', 'due_date', 'is_prorated', 'prorata_days', 'period_days', 'subtotal', 'discount', 'tax', 'total', 'amount_paid', 'status', 'paid_at', 'notes'])
                + [
                    'items' => $invoice->items->map->only(['description', 'quantity', 'unit_price', 'amount'])->values(),
                    'payments' => $invoice->payments->map(fn ($payment) => [
                        'method' => $payment->method->value,
                        'channel' => $payment->channel,
                        'amount' => $payment->amount,
                        'paid_at' => $payment->paid_at,
                    ])->values(),
                ],
            'billTo' => $billTo,
            'payUrl' => $invoice->customer !== null ? url("/isolir/{$invoice->customer->customer_code}") : null,
        ];
    }

    /**
     * Jalankan generator invoice harian sekarang (biasanya otomatis pukul 08:00).
     */
    public function generate(): RedirectResponse
    {
        GenerateMonthlyInvoicesJob::dispatch();

        Toast::success('Generate invoice siklus berjalan sedang diproses di antrean.');

        return back();
    }

    /**
     * Hapus permanen invoice pelanggan yang belum pernah dibayar, agar periodenya bisa ditagih lagi.
     */
    public function destroy(Request $request, Invoice $invoice, DeleteInvoice $delete): RedirectResponse
    {
        $number = $invoice->invoice_number;

        try {
            $reopening = $delete->handle($invoice, $request->user());
        } catch (ValidationException $exception) {
            Toast::error($exception->validator->errors()->first());

            return back();
        }

        Toast::success($reopening
            ? "Invoice {$number} dihapus. Pelanggan terisolir dibuka kembali bila tidak ada tunggakan lain."
            : "Invoice {$number} dihapus; periodenya bisa ditagih lagi.");

        return back();
    }

    /**
     * Urai pengaturan "Nama Bank | Nomor Rekening | Atas Nama" (satu rekening per baris).
     *
     * @return list<array{bank: string, number: string, holder: string|null}>
     */
    private function bankAccounts(string $raw): array
    {
        return collect(preg_split('/\R/', $raw) ?: [])
            ->map(fn (string $line): array => array_map('trim', explode('|', $line)))
            ->filter(fn (array $parts): bool => ($parts[0] ?? '') !== '' && ($parts[1] ?? '') !== '')
            ->map(fn (array $parts): array => ['bank' => $parts[0], 'number' => $parts[1], 'holder' => ($parts[2] ?? '') !== '' ? $parts[2] : null])
            ->values()
            ->all();
    }

    /**
     * @return array<string, string|Closure|Expression>
     */
    private function sortColumns(): array
    {
        return [
            'invoice_number' => 'invoice_number',
            'customer_code' => fn () => Customer::query()->select('customer_code')->whereColumn('customers.id', 'invoices.customer_id'),
            'customer' => fn () => Customer::query()->select('name')->whereColumn('customers.id', 'invoices.customer_id'),
            'period' => 'period_start',
            'due_date' => 'due_date',
            'total' => 'total',
            'remaining' => DB::raw('total - amount_paid'),
            'status' => 'status',
        ];
    }
}
