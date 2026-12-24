<?php

namespace App\Services\Reports;

use App\Enums\PaymentStatus;
use App\Enums\VoucherStatus;
use App\Models\Expense;
use App\Models\Payment;
use App\Models\Voucher;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;

/**
 * Laporan laba rugi bulanan: pendapatan (PPPoE, voucher, VPN, biaya akses mitra) dikurangi pengeluaran OPEX gabungan.
 * Pendapatan dicatat saat uang diterima (paid_at) dan voucher saat login pertama (terjual/terpakai).
 */
class ProfitLossReport
{
    /**
     * @return array{month: string, revenue: array{pppoe: int, pppoe_by_method: array<string, int>, vouchers: int, vpn: int, mitra_fee: int, total: int}, mitra_cash: int, expenses: array{total: int, by_category: list<array{name: string, type: string, amount: int}>}, net_profit: int, margin: float|null}
     */
    public function forMonth(CarbonImmutable $month): array
    {
        $start = $month->startOfMonth();
        $end = $month->endOfMonth();

        // Sumber ditentukan dari invoicenya; join biasa agar pembayaran atas invoice yang sudah dihapus tetap terhitung.
        $payments = Payment::query()
            ->join('invoices', 'invoices.id', '=', 'payments.invoice_id')
            ->where('payments.status', PaymentStatus::Paid)
            ->whereBetween('payments.paid_at', [$start, $end])
            ->whereNull('payments.mitra_id')
            ->selectRaw("case when invoices.vpn_account_id is not null then 'vpn' when invoices.customer_id is not null then 'pppoe' else 'mitra_fee' end as source")
            ->selectRaw('payments.method as method, sum(payments.amount) as total')
            ->groupBy('source', 'payments.method')
            ->toBase()
            ->get();

        $bySource = fn (string $source): int => (int) $payments->where('source', $source)->sum('total');
        $pppoeByMethod = $payments->where('source', 'pppoe')->mapWithKeys(fn (object $row): array => [$row->method => (int) $row->total])->all();

        $mitraCash = (int) Payment::query()
            ->where('status', PaymentStatus::Paid)
            ->whereBetween('paid_at', [$start, $end])
            ->whereNotNull('mitra_id')
            ->sum('amount');

        $vouchers = (int) Voucher::query()
            ->whereIn('status', [VoucherStatus::Active, VoucherStatus::Expired])
            ->whereBetween('first_login_at', [$start, $end])
            ->sum('price');

        $categories = Expense::query()
            ->join('expense_categories', 'expense_categories.id', '=', 'expenses.expense_category_id')
            ->whereNull('expenses.deleted_at')
            ->whereBetween('expenses.expense_date', [$start->toDateString(), $end->toDateString()])
            ->groupBy('expense_categories.id', 'expense_categories.name', 'expense_categories.type')
            ->orderByDesc(DB::raw('sum(expenses.amount)'))
            ->get(['expense_categories.name', 'expense_categories.type', DB::raw('sum(expenses.amount) as amount')])
            ->map(fn ($row): array => ['name' => $row->name, 'type' => (string) $row->type, 'amount' => (int) $row->amount])
            ->all();

        $expenseTotal = array_sum(array_column($categories, 'amount'));
        $pppoe = $bySource('pppoe');
        $vpn = $bySource('vpn');
        $mitraFee = $bySource('mitra_fee');
        $revenue = $pppoe + $vouchers + $vpn + $mitraFee;

        return [
            'month' => $start->format('Y-m'),
            'revenue' => ['pppoe' => $pppoe, 'pppoe_by_method' => $pppoeByMethod, 'vouchers' => $vouchers, 'vpn' => $vpn, 'mitra_fee' => $mitraFee, 'total' => $revenue],
            'mitra_cash' => $mitraCash,
            'expenses' => ['total' => $expenseTotal, 'by_category' => $categories],
            'net_profit' => $revenue - $expenseTotal,
            'margin' => $revenue > 0 ? round(($revenue - $expenseTotal) / $revenue * 100, 1) : null,
        ];
    }

    /**
     * Ringkasan beberapa bulan terakhir (terlama lebih dulu) untuk grafik tren.
     *
     * @return list<array{month: string, pppoe: int, vouchers: int, vpn: int, mitra_fee: int, revenue: int, expenses: int, net_profit: int}>
     */
    public function trend(CarbonImmutable $upTo, int $months = 6): array
    {
        $rows = [];

        for ($i = $months - 1; $i >= 0; $i--) {
            $report = $this->forMonth($upTo->startOfMonth()->subMonthsNoOverflow($i));
            $rows[] = ['month' => $report['month'], 'pppoe' => $report['revenue']['pppoe'], 'vouchers' => $report['revenue']['vouchers'], 'vpn' => $report['revenue']['vpn'], 'mitra_fee' => $report['revenue']['mitra_fee'], 'revenue' => $report['revenue']['total'], 'expenses' => $report['expenses']['total'], 'net_profit' => $report['net_profit']];
        }

        return $rows;
    }
}
