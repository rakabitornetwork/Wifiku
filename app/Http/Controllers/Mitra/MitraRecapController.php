<?php

namespace App\Http\Controllers\Mitra;

use App\Enums\PaymentStatus;
use App\Http\Controllers\Controller;
use App\Models\Payment;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class MitraRecapController extends Controller
{
    /**
     * Rekap uang tunai yang diterima mitra pada satu bulan (zona waktu aplikasi).
     */
    public function index(Request $request): Response
    {
        $mitra = $request->user();
        $month = $this->resolveMonth($request->query('bulan'));

        $payments = Payment::query()
            ->with(['invoice:id,invoice_number', 'customer:id,name', 'receiver:id,name'])
            ->where('mitra_id', $mitra->id)
            ->where('status', PaymentStatus::Paid)
            ->whereBetween('paid_at', [$month->startOfMonth(), $month->endOfMonth()])
            ->orderByDesc('paid_at')
            ->get()
            ->map(fn (Payment $payment): array => [
                'id' => $payment->id,
                'invoice_number' => $payment->invoice?->invoice_number,
                'customer_name' => $payment->customer?->name,
                'amount' => $payment->amount,
                'paid_at' => $payment->paid_at?->toIso8601String(),
                'received_by' => $payment->receiver?->name,
            ]);

        return Inertia::render('Mitra/Recap', [
            'month' => $month->format('Y-m'),
            'total' => (int) $payments->sum('amount'),
            'payments' => $payments->values(),
        ]);
    }

    private function resolveMonth(mixed $value): CarbonImmutable
    {
        if (is_string($value) && preg_match('/^\d{4}-(0[1-9]|1[0-2])$/', $value) === 1) {
            return CarbonImmutable::createFromFormat('!Y-m', $value);
        }

        return CarbonImmutable::now()->startOfMonth();
    }
}
