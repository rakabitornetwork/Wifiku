<?php

namespace App\Services\Reports;

use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Models\Invoice;
use App\Models\Payment;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;

/**
 * Daftar pembayaran yang sudah diterima per bulan (menurut paid_at). Pembayaran yang dibatalkan tidak ikut.
 */
class PaymentReport
{
    /**
     * @param  array{method: ?PaymentMethod, router: int, receiver: int, search: string}  $filters
     * @return Builder<Payment>
     */
    public function query(CarbonImmutable $month, array $filters): Builder
    {
        $search = $filters['search'];

        return Payment::query()
            ->where('status', PaymentStatus::Paid)
            ->whereBetween('paid_at', [$month->startOfMonth(), $month->endOfMonth()])
            ->when($filters['method'], fn ($query, PaymentMethod $method) => $query->where('method', $method))
            ->when($filters['router'] > 0, fn ($query) => $query->whereHas('invoice.customer', fn ($query) => $query->where('router_id', $filters['router'])))
            ->when($filters['receiver'] > 0, fn ($query) => $query->where('received_by', $filters['receiver']))
            ->when($search !== '', fn ($query) => $query->whereHas('invoice', fn ($query) => $query->where(fn ($query) => $query
                ->where('invoice_number', 'like', "%{$search}%")
                ->orWhereHas('customer', fn ($query) => $query->where('name', 'like', "%{$search}%")->orWhere('customer_code', 'like', "%{$search}%"))
                ->orWhereHas('mitra', fn ($query) => $query->where('name', 'like', "%{$search}%"))
                ->orWhereHas('vpnAccount', fn ($query) => $query->where('name', 'like', "%{$search}%")->orWhere('username', 'like', "%{$search}%")))))
            ->with([
                // Invoice yang sudah dihapus tetap ditampilkan karena uangnya sudah diterima.
                'invoice' => fn ($query) => $query->withTrashed()->select(['id', 'invoice_number', 'customer_id', 'vpn_account_id', 'mitra_id']),
                'invoice.customer:id,customer_code,name',
                'invoice.vpnAccount:id,name',
                'invoice.mitra:id,name',
                'receiver:id,name',
                'mitra:id,name',
                'paymentGateway:id,name',
            ]);
    }

    /**
     * Ringkasan seluruh hasil filter (bukan hanya halaman yang tampil). `mitra_cash` adalah bagian dari total
     * yang diterima mitra, sehingga Laporan Laba Rugi tidak menghitungnya sebagai pendapatan.
     *
     * @param  Builder<Payment>  $query
     * @return array{total: int, count: int, payers: int, mitra_cash: int, by_method: array<string, int>}
     */
    public function summary(Builder $query): array
    {
        $byMethod = (clone $query)->reorder()
            ->selectRaw('method, sum(amount) as total')
            ->groupBy('method')
            ->toBase()
            ->pluck('total', 'method')
            ->map(fn (mixed $total): int => (int) $total)
            ->all();

        $payers = Invoice::withTrashed()
            ->whereIn('id', (clone $query)->reorder()->select('invoice_id'))
            ->select(['customer_id', 'vpn_account_id', 'mitra_id'])
            ->toBase()
            ->get()
            ->unique(fn (object $invoice): string => match (true) {
                $invoice->customer_id !== null => "customer-{$invoice->customer_id}",
                $invoice->vpn_account_id !== null => "vpn-{$invoice->vpn_account_id}",
                default => "mitra-{$invoice->mitra_id}",
            })
            ->count();

        return [
            'total' => array_sum($byMethod),
            'count' => (clone $query)->count(),
            'payers' => $payers,
            'mitra_cash' => (int) (clone $query)->whereNotNull('mitra_id')->sum('amount'),
            'by_method' => $byMethod,
        ];
    }

    /**
     * @return array{id: int, paid_at: string, payer: string, payer_code: ?string, invoice_number: ?string, method: string, channel: ?string, receiver: string, amount: int}
     */
    public function row(Payment $payment): array
    {
        $invoice = $payment->invoice;

        return [
            'id' => $payment->id,
            'paid_at' => $payment->paid_at->toIso8601String(),
            'payer' => $invoice?->customer?->name ?? $invoice?->vpnAccount?->name ?? $invoice?->mitra?->name ?? '-',
            'payer_code' => $invoice?->customer?->customer_code,
            'invoice_number' => $invoice?->invoice_number,
            'method' => $payment->method->value,
            'channel' => $payment->channel,
            'receiver' => match (true) {
                $payment->mitra !== null => "Mitra {$payment->mitra->name}",
                $payment->receiver !== null => $payment->receiver->name,
                default => $payment->paymentGateway?->name ?? '-',
            },
            'amount' => $payment->amount,
        ];
    }
}
