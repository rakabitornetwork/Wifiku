<?php

namespace App\Http\Controllers;

use App\Enums\PaymentMethod;
use App\Models\Payment;
use App\Models\Router;
use App\Models\User;
use App\Services\Reports\PaymentReport;
use App\Services\Reports\ProfitLossReport;
use App\Services\Reports\VoucherSalesReport;
use App\Services\Settings\SettingService;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class ReportController extends Controller
{
    public function profitLoss(Request $request, ProfitLossReport $report): Response
    {
        $month = $this->month($request);

        return Inertia::render('Reports/ProfitLoss', [
            'report' => $report->forMonth($month),
            'trend' => $report->trend($month),
        ]);
    }

    /**
     * Pratinjau cetak Laporan Laba Rugi: halaman A4 tanpa layout admin, siap dicetak ke printer atau disimpan sebagai PDF.
     */
    public function profitLossPrint(Request $request, ProfitLossReport $report, SettingService $settings): Response
    {
        $month = $this->month($request);

        return Inertia::render('Print/ProfitLoss', [
            'report' => $report->forMonth($month),
            'trend' => $report->trend($month),
            'company' => $this->company($settings),
            'printedBy' => $request->user()?->name,
        ]);
    }

    public function voucherSales(Request $request, VoucherSalesReport $report): Response
    {
        $month = $this->month($request);

        return Inertia::render('Reports/VoucherSales', ['month' => $month->format('Y-m'), 'report' => $report->forMonth($month)]);
    }

    public function payments(Request $request, PaymentReport $report): Response
    {
        $month = $this->month($request);
        $filters = $this->paymentFilters($request);
        $query = $report->query($month, $filters);
        $summary = $report->summary($query);

        $payments = $query
            ->orderByDesc('paid_at')
            ->orderByDesc('id')
            ->tap(fn ($query) => $this->applySort($query, ['paid_at' => 'paid_at', 'method' => 'method', 'amount' => 'amount']))
            ->paginate($this->perPage(15))
            ->withQueryString()
            ->through(fn (Payment $payment): array => $report->row($payment));

        return Inertia::render('Reports/Payments', [
            'month' => $month->format('Y-m'),
            'payments' => $payments,
            'summary' => $summary,
            'routers' => Router::orderBy('name')->get(['id', 'name']),
            'receivers' => User::whereIn('id', Payment::whereNotNull('received_by')->select('received_by'))->orderBy('name')->get(['id', 'name']),
            'filters' => [
                'method' => $filters['method']?->value ?? '',
                'router' => $filters['router'] > 0 ? (string) $filters['router'] : '',
                'receiver' => $filters['receiver'] > 0 ? (string) $filters['receiver'] : '',
                'search' => $filters['search'],
            ],
        ]);
    }

    /**
     * Pratinjau cetak Laporan Pembayaran: seluruh hasil filter tanpa paginasi.
     */
    public function paymentsPrint(Request $request, PaymentReport $report, SettingService $settings): Response
    {
        $month = $this->month($request);
        $query = $report->query($month, $this->paymentFilters($request));

        return Inertia::render('Print/Payments', [
            'month' => $month->format('Y-m'),
            'summary' => $report->summary($query),
            'payments' => $query->orderBy('paid_at')->orderBy('id')->get()->map(fn (Payment $payment): array => $report->row($payment)),
            'company' => $this->company($settings),
            'printedBy' => $request->user()?->name,
        ]);
    }

    /**
     * @return array{method: ?PaymentMethod, router: int, receiver: int, search: string}
     */
    private function paymentFilters(Request $request): array
    {
        return [
            'method' => PaymentMethod::tryFrom((string) $request->query('method')),
            'router' => (int) $request->query('router'),
            'receiver' => (int) $request->query('receiver'),
            'search' => trim((string) $request->query('search')),
        ];
    }

    /**
     * Identitas perusahaan untuk kop halaman cetak.
     *
     * @return array{name: ?string, address: ?string, whatsapp: ?string, email: ?string}
     */
    private function company(SettingService $settings): array
    {
        return [
            'name' => $settings->get('company', 'name', config('app.name')),
            'address' => $settings->get('company', 'address'),
            'whatsapp' => $settings->get('company', 'cs_whatsapp'),
            'email' => $settings->get('company', 'email'),
        ];
    }

    private function month(Request $request): CarbonImmutable
    {
        return preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', (string) $request->query('month'))
            ? CarbonImmutable::createFromFormat('Y-m-d', $request->query('month').'-01')->startOfDay()
            : CarbonImmutable::today()->startOfMonth();
    }
}
