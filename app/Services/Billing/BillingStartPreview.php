<?php

namespace App\Services\Billing;

use App\Enums\BillingMode;
use App\Models\Customer;
use Carbon\CarbonImmutable;

/**
 * Pratinjau kapan invoice pertama (atau berikutnya) terbit untuk sebuah Awal penagihan, memakai aturan yang sama dengan
 * penagih harian. Dipakai form pelanggan untuk memperingatkan Awal penagihan yang membuat invoice terbit seketika.
 */
class BillingStartPreview
{
    public function __construct(
        private readonly InvoiceGeneratorService $generator,
        private readonly ProrataCalculator $prorata,
    ) {}

    /**
     * $mode adalah mode penagihan pelanggan; null mengikuti pengaturan sistem. Bila $monthlyPrice diberikan, hasilnya memuat perkiraan nominal invoice (prorata bila layanan mulai di tengah siklus),
     * dihitung dengan ProrataCalculator yang sama dengan penerbit invoice.
     *
     * @return array{immediate: bool, postpaid: bool, issue_date: string, period_start: string, period_end: string, due_date: string, prorated: bool, suggested_installed_at: string|null, monthly_price: int|null, amount: int|null, prorata_days: int|null, period_days: int|null}
     */
    public function handle(CarbonImmutable $installedAt, int $billingDay, int $dueDays, ?Customer $customer, ?CarbonImmutable $today = null, ?int $monthlyPrice = null, ?BillingMode $mode = null): array
    {
        $today = ($today ?? CarbonImmutable::today())->startOfDay();
        $installedAt = $installedAt->startOfDay();
        $postpaid = $this->generator->isPostpaid($mode);
        $lastBilled = $customer?->invoices()->withTrashed()->max('period_end');
        $lastBilled = $lastBilled === null ? null : CarbonImmutable::parse($lastBilled)->startOfDay();

        [$cycleStart, $cycleEnd] = $this->generator->billableCycle($billingDay, $today, $mode);

        $alreadyBilled = $lastBilled !== null && $lastBilled->greaterThanOrEqualTo($cycleEnd);

        if ($postpaid) {
            $due = ! $alreadyBilled && $installedAt->lessThanOrEqualTo($cycleEnd);
        } else {
            $due = ! $alreadyBilled && $installedAt->lessThanOrEqualTo($today);
        }

        if ($due) {
            // Penagih harian menerbitkannya pada jalan berikutnya.
            $serviceStart = $installedAt->max($cycleStart);
            $issue = $today;
            $periodEnd = $cycleEnd;
        } else {
            // Siklus pertama yang belum ditagih: yang memuat Awal penagihan, atau sesudah siklus yang sudah ditagih.
            $anchor = $installedAt->max($alreadyBilled ? $cycleEnd->addDay() : $installedAt);
            $anchor = $postpaid ? $anchor : $anchor->max($today);
            [$next, $periodEnd] = $this->generator->cycleContaining($billingDay, $anchor);
            $serviceStart = $installedAt->max($next);
            $issue = $postpaid ? $periodEnd->addDay()->subDays($this->generator->issueLeadDays($mode)) : $serviceStart->max($today);
            $cycleStart = $next;
        }

        $dueDate = $postpaid ? $issue->max($periodEnd->addDay())->addDays($dueDays) : $issue->addDays($dueDays);

        $prorated = $serviceStart->greaterThan($cycleStart);
        $estimate = $monthlyPrice === null ? null : $this->prorata->calculate($monthlyPrice, $serviceStart, $cycleStart, $periodEnd);

        return [
            'immediate' => $due,
            'postpaid' => $postpaid,
            'issue_date' => $issue->toDateString(),
            'period_start' => $serviceStart->toDateString(),
            'period_end' => $periodEnd->toDateString(),
            'due_date' => $dueDate->toDateString(),
            'prorated' => $prorated,
            // Awal penagihan terdekat yang membuat invoice pertama menunggu siklus berikutnya (hanya saat terbit seketika).
            'suggested_installed_at' => $due && $postpaid && $lastBilled === null ? $cycleEnd->addDay()->toDateString() : null,
            'monthly_price' => $monthlyPrice,
            'amount' => $monthlyPrice === null ? null : ($prorated ? $estimate['amount'] : $monthlyPrice),
            'prorata_days' => $prorated ? ($estimate['days'] ?? null) : null,
            'period_days' => $prorated ? ($estimate['period_days'] ?? null) : null,
        ];
    }
}
