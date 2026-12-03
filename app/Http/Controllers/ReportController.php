<?php

namespace App\Http\Controllers;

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
            'company' => [
                'name' => $settings->get('company', 'name', config('app.name')),
                'address' => $settings->get('company', 'address'),
                'whatsapp' => $settings->get('company', 'cs_whatsapp'),
                'email' => $settings->get('company', 'email'),
            ],
            'printedBy' => $request->user()?->name,
        ]);
    }

    public function voucherSales(Request $request, VoucherSalesReport $report): Response
    {
        $month = $this->month($request);

        return Inertia::render('Reports/VoucherSales', ['month' => $month->format('Y-m'), 'report' => $report->forMonth($month)]);
    }

    private function month(Request $request): CarbonImmutable
    {
        return preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', (string) $request->query('month'))
            ? CarbonImmutable::createFromFormat('Y-m-d', $request->query('month').'-01')->startOfDay()
            : CarbonImmutable::today()->startOfMonth();
    }
}
