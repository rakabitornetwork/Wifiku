<?php

namespace App\Services\Dashboard;

use App\Enums\AssetStatus;
use App\Enums\AssetType;
use App\Enums\CustomerStatus;
use App\Enums\InvoiceStatus;
use App\Enums\OutageStatus;
use App\Enums\RouterStatus;
use App\Enums\VoucherStatus;
use App\Enums\WhatsappMessageStatus;
use App\Models\Asset;
use App\Models\Customer;
use App\Models\CustomerDailyUsage;
use App\Models\CustomerUsage;
use App\Models\Invoice;
use App\Models\Outage;
use App\Models\Router;
use App\Models\User;
use App\Models\Voucher;
use App\Models\WhatsappMessage;
use App\Services\Reports\ProfitLossReport;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Collection as SupportCollection;
use Illuminate\Support\Facades\DB;
use Spatie\Activitylog\Models\Activity;

/**
 * Data widget informasi dashboard admin. Setiap widget hanya dihitung dan dikirim bila pengguna punya
 * permission yang relevan, sehingga angka keuangan tidak sampai ke browser teknisi.
 */
class DashboardWidgets
{
    /** Batas redaman ONT (dBm), sama dengan halaman Monitoring. */
    public const WARNING_DBM = -25;

    public const CRITICAL_DBM = -27;

    public function __construct(private readonly ProfitLossReport $profitLoss) {}

    /**
     * @return array<string, mixed>
     */
    public function for(User $user, ?CarbonImmutable $now = null): array
    {
        $now ??= CarbonImmutable::now();
        $widgets = [];

        if ($user->can(Permissions::REPORTS_VIEW)) {
            $widgets['finance'] = $this->finance($now);
        }

        if ($user->can(Permissions::INVOICES_VIEW)) {
            $widgets['collection'] = $this->collection($now);
            $widgets['overdue'] = $this->overdue($now);
        }

        if ($user->can(Permissions::INVOICES_VIEW)) {
            $widgets['upcoming'] = $this->upcoming($now);
        }

        if ($user->can(Permissions::ASSETS_MANAGE)) {
            $widgets['weak_signal'] = $this->weakSignal();
        }

        if ($user->can(Permissions::CUSTOMERS_VIEW)) {
            $widgets['pppoe_offline'] = $this->pppoeOffline();
            $widgets['usage_ranking'] = $this->usageRanking();
        }

        if ($user->can(Permissions::VOUCHERS_MANAGE) || $user->can(Permissions::REPORTS_VIEW)) {
            $widgets['voucher_today'] = $this->voucherToday($now);
        }

        $attention = $this->attention($user, $now);

        if ($attention !== []) {
            $widgets['attention'] = $attention;
        }

        if ($user->can(Permissions::AUDIT_VIEW)) {
            $widgets['activity'] = $this->activity();
        }

        return $widgets;
    }

    /**
     * Pendapatan dan pengeluaran 6 bulan terakhir beserta perbandingan laba bulan ini dengan bulan lalu.
     *
     * @return array{trend: list<array{month: string, pppoe: int, vouchers: int, vpn: int, mitra_fee: int, revenue: int, expenses: int, net_profit: int}>, current: array{pppoe: int, vouchers: int, vpn: int, mitra_fee: int, revenue: int, expenses: int, net_profit: int}, revenue_change: float|null}
     */
    private function finance(CarbonImmutable $now): array
    {
        $trend = $this->profitLoss->trend($now, 6);
        $current = $trend[count($trend) - 1];
        $previous = $trend[count($trend) - 2] ?? null;

        return [
            'trend' => $trend,
            'current' => ['pppoe' => $current['pppoe'], 'vouchers' => $current['vouchers'], 'vpn' => $current['vpn'], 'mitra_fee' => $current['mitra_fee'], 'revenue' => $current['revenue'], 'expenses' => $current['expenses'], 'net_profit' => $current['net_profit']],
            'revenue_change' => $previous !== null && $previous['revenue'] > 0 ? round(($current['revenue'] - $previous['revenue']) / $previous['revenue'] * 100, 1) : null,
        ];
    }

    /**
     * Seberapa banyak tagihan bulan ini sudah tertagih: yang dilunasi bulan ini ditambah semua yang belum lunas,
     * termasuk tunggakan bulan sebelumnya (aturan bulan sama dengan halaman Tagihan & Invoice).
     * Rincian per router ikut dikirim agar kartu bisa berganti router tanpa memuat ulang halaman.
     *
     * @return array{billed: int, collected: int, invoices: int, paid_invoices: int, percent: int, routers: list<array{id: int, name: string, billed: int, collected: int, invoices: int, paid_invoices: int, percent: int}>}
     */
    private function collection(CarbonImmutable $now): array
    {
        $rows = Invoice::query()
            ->whereNotNull('customer_id')
            ->whereDoesntHave('customer', fn ($query) => $query->whereNotNull('mitra_id'))
            ->where('status', '!=', InvoiceStatus::Cancelled)
            ->inMonth($now)
            ->selectRaw('(select router_id from customers where customers.id = invoices.customer_id) as router_id')
            ->selectRaw('count(*) as invoices, coalesce(sum(total), 0) as billed, coalesce(sum(amount_paid), 0) as collected')
            ->selectRaw('coalesce(sum(case when status = ? then 1 else 0 end), 0) as paid_invoices', [InvoiceStatus::Paid->value])
            ->groupBy('router_id')
            ->toBase()
            ->get();

        return [
            ...$this->collectionTotals($rows),
            'routers' => Router::query()->orderBy('name')->get(['id', 'name'])
                ->map(fn (Router $router): array => ['id' => $router->id, 'name' => $router->name, ...$this->collectionTotals($rows->where('router_id', $router->id))])
                ->all(),
        ];
    }

    /**
     * @param  SupportCollection<int, \stdClass>  $rows
     * @return array{billed: int, collected: int, invoices: int, paid_invoices: int, percent: int}
     */
    private function collectionTotals(SupportCollection $rows): array
    {
        $billed = (int) $rows->sum('billed');
        $collected = min((int) $rows->sum('collected'), $billed);

        return [
            'billed' => $billed,
            'collected' => $collected,
            'invoices' => (int) $rows->sum('invoices'),
            'paid_invoices' => (int) $rows->sum('paid_invoices'),
            'percent' => $billed > 0 ? (int) round($collected / $billed * 100) : 0,
        ];
    }

    /**
     * Tagihan lewat jatuh tempo yang paling lama menunggak.
     *
     * @return array{count: int, total: int, items: list<array{invoice_number: string, customer: string, customer_code: string, outstanding: int, days_late: int, mitra: string|null}>}
     */
    private function overdue(CarbonImmutable $now): array
    {
        $query = fn () => Invoice::query()
            ->whereNotNull('customer_id')
            ->whereIn('status', [InvoiceStatus::Unpaid, InvoiceStatus::Partial])
            ->whereDate('due_date', '<', $now->toDateString());

        $summary = $query()->selectRaw('count(*) as total, coalesce(sum(total - amount_paid), 0) as outstanding')->first();

        $items = $query()
            ->with('customer:id,name,customer_code,mitra_id', 'customer.mitra:id,name')
            ->orderBy('due_date')
            ->limit(6)
            ->get(['id', 'invoice_number', 'customer_id', 'due_date', 'total', 'amount_paid'])
            ->map(fn (Invoice $invoice): array => [
                'invoice_number' => $invoice->invoice_number,
                'customer' => $invoice->customer?->name ?? '-',
                'customer_code' => $invoice->customer?->customer_code ?? '-',
                'outstanding' => max(0, $invoice->total - $invoice->amount_paid),
                'days_late' => (int) $invoice->due_date->startOfDay()->diffInDays($now->startOfDay()),
                'mitra' => $invoice->customer?->mitra?->name,
            ])->all();

        return ['count' => (int) $summary->total, 'total' => (int) $summary->outstanding, 'items' => $items];
    }

    /**
     * Tagihan yang jatuh tempo hari ini sampai 3 hari ke depan, belum lunas.
     *
     * @return array{count: int, total: int, items: list<array{invoice_number: string, customer: string, outstanding: int, due_in_days: int, mitra: string|null}>}
     */
    private function upcoming(CarbonImmutable $now): array
    {
        $query = fn () => Invoice::query()
            ->whereNotNull('customer_id')
            ->whereIn('status', [InvoiceStatus::Unpaid, InvoiceStatus::Partial])
            ->whereDate('due_date', '>=', $now->toDateString())
            ->whereDate('due_date', '<=', $now->addDays(3)->toDateString());

        $summary = $query()->selectRaw('count(*) as total, coalesce(sum(total - amount_paid), 0) as outstanding')->first();

        $items = $query()
            ->with('customer:id,name,mitra_id', 'customer.mitra:id,name')
            ->orderBy('due_date')
            ->limit(6)
            ->get(['id', 'invoice_number', 'customer_id', 'due_date', 'total', 'amount_paid'])
            ->map(fn (Invoice $invoice): array => [
                'invoice_number' => $invoice->invoice_number,
                'customer' => $invoice->customer?->name ?? '-',
                'outstanding' => max(0, $invoice->total - $invoice->amount_paid),
                'due_in_days' => (int) $now->startOfDay()->diffInDays($invoice->due_date->startOfDay(), false),
                'mitra' => $invoice->customer?->mitra?->name,
            ])->all();

        return ['count' => (int) $summary->total, 'total' => (int) $summary->outstanding, 'items' => $items];
    }

    /**
     * Pelanggan aktif yang sesi PPPoE-nya terputus menurut pembacaan terakhir. Router offline tidak dihitung karena
     * datanya basi dan sudah tampil di widget router offline.
     *
     * @return array{tracked: int, offline: int, routers: list<array{name: string, offline: int, tracked: int}>, items: list<array{name: string, code: string, router: string|null, since: string|null}>}
     */
    private function pppoeOffline(): array
    {
        $tracked = Customer::query()
            ->where('status', CustomerStatus::Active)
            ->whereNotNull('pppoe_online')
            ->whereHas('router', fn ($query) => $query->where('status', RouterStatus::Online));

        $offline = (clone $tracked)->where('pppoe_online', false);

        $perRouter = (clone $tracked)
            ->selectRaw('router_id, count(*) as tracked, sum(case when pppoe_online = 0 then 1 else 0 end) as offline')
            ->groupBy('router_id')
            ->havingRaw('sum(case when pppoe_online = 0 then 1 else 0 end) > 0')
            ->orderByDesc('offline')
            ->limit(5)
            ->get();

        $names = Router::query()->whereIn('id', $perRouter->pluck('router_id'))->pluck('name', 'id');

        $routers = $perRouter
            ->map(fn ($row): array => ['name' => (string) $names->get($row->router_id), 'offline' => (int) $row->offline, 'tracked' => (int) $row->tracked])
            ->all();

        $items = (clone $offline)
            ->with('router:id,name')
            ->orderByDesc('pppoe_changed_at')
            ->limit(6)
            ->get(['id', 'name', 'customer_code', 'router_id', 'pppoe_changed_at'])
            ->map(fn (Customer $customer): array => [
                'name' => $customer->name,
                'code' => $customer->customer_code,
                'router' => $customer->router?->name,
                'since' => $customer->pppoe_changed_at?->toIso8601String(),
            ])->all();

        return ['tracked' => (clone $tracked)->count(), 'offline' => (clone $offline)->count(), 'routers' => $routers, 'items' => $items];
    }

    /**
     * Pelanggan dengan pemakaian bandwidth tertinggi dan terendah hari ini, minggu ini (Senin sampai sekarang), dan
     * bulan ini menurut WIB. Peringkat terendah hanya memuat yang benar-benar memakai; jumlah yang tidak memakai
     * sama sekali dilaporkan terpisah agar daftar tidak penuh angka nol.
     *
     * @return array<string, array{idle: int, top: list<array<string, mixed>>, bottom: list<array<string, mixed>>}>
     */
    private function usageRanking(): array
    {
        $now = now(CustomerUsage::TIMEZONE);
        $activeCustomers = Customer::query()->where('status', CustomerStatus::Active)->count();

        $periods = [
            'day' => CustomerDailyUsage::query()->where('date', $now->toDateString()),
            'week' => CustomerDailyUsage::query()->whereBetween('date', [$now->copy()->startOfWeek()->toDateString(), $now->toDateString()]),
            'month' => CustomerUsage::query()->where('month', CustomerUsage::currentMonth()),
        ];

        return collect($periods)->map(function ($query) use ($activeCustomers): array {
            $totals = $query
                ->selectRaw('customer_id, sum(download_bytes) as download, sum(upload_bytes) as upload, sum(download_bytes + upload_bytes) as total')
                ->groupBy('customer_id')
                ->havingRaw('sum(download_bytes + upload_bytes) > 0');

            $pick = fn (string $direction): array => $this->rankedUsage((clone $totals)->orderBy('total', $direction)->limit(5)->get());

            return [
                'idle' => max(0, $activeCustomers - (clone $totals)->get()->count()),
                'top' => $pick('desc'),
                'bottom' => $pick('asc'),
            ];
        })->all();
    }

    /**
     * @param  Collection<int, mixed>  $rows
     * @return list<array<string, mixed>>
     */
    private function rankedUsage(Collection $rows): array
    {
        $customers = Customer::query()->with('router:id,name')->whereIn('id', $rows->pluck('customer_id'))->get(['id', 'name', 'customer_code', 'router_id'])->keyBy('id');

        return $rows->map(fn ($row): array => [
            'name' => $customers->get($row->customer_id)?->name ?? '-',
            'code' => $customers->get($row->customer_id)?->customer_code,
            'router' => $customers->get($row->customer_id)?->router?->name,
            'download' => (int) $row->download,
            'upload' => (int) $row->upload,
            'total' => (int) $row->total,
        ])->all();
    }

    /**
     * Voucher yang terjual hari ini (login pertama, sama dengan definisi laporan penjualan) dibanding kemarin.
     *
     * @return array{count: int, revenue: int, yesterday_revenue: int, revenue_change: float|null, top_profiles: list<array{name: string, count: int}>}
     */
    private function voucherToday(CarbonImmutable $now): array
    {
        $sold = fn (CarbonImmutable $day) => Voucher::query()
            ->whereIn('status', [VoucherStatus::Active, VoucherStatus::Expired])
            ->whereBetween('first_login_at', [$day->startOfDay(), $day->endOfDay()]);

        $today = $sold($now)->selectRaw('count(*) as total, coalesce(sum(price), 0) as revenue')->first();
        $yesterday = (int) $sold($now->subDay())->sum('price');
        $revenue = (int) $today->revenue;

        $top = $sold($now)
            ->join('hotspot_profiles', 'hotspot_profiles.id', '=', 'vouchers.hotspot_profile_id')
            ->groupBy('hotspot_profiles.id', 'hotspot_profiles.name')
            ->orderByDesc(DB::raw('count(*)'))
            ->limit(3)
            ->get(['hotspot_profiles.name', DB::raw('count(*) as total')])
            ->map(fn ($row): array => ['name' => $row->name, 'count' => (int) $row->total])
            ->all();

        return [
            'count' => (int) $today->total,
            'revenue' => $revenue,
            'yesterday_revenue' => $yesterday,
            'revenue_change' => $yesterday > 0 ? round(($revenue - $yesterday) / $yesterday * 100, 1) : null,
            'top_profiles' => $top,
        ];
    }

    /**
     * ONT terpasang dengan redaman terburuk (di bawah batas peringatan).
     *
     * @return array{count: int, critical: int, items: list<array{customer: string, serial_number: string, rx_power: float, level: 'warning'|'critical'}>}
     */
    private function weakSignal(): array
    {
        $weak = fn () => Asset::query()
            ->where('type', AssetType::Ont)
            ->where('status', AssetStatus::Installed)
            ->whereNotNull('last_rx_power')
            ->where('last_rx_power', '<', self::WARNING_DBM);

        $items = $weak()
            ->with('customer:id,name')
            ->orderBy('last_rx_power')
            ->limit(6)
            ->get(['id', 'customer_id', 'serial_number', 'last_rx_power'])
            ->map(fn (Asset $asset): array => [
                'customer' => $asset->customer?->name ?? 'Belum terhubung ke pelanggan',
                'serial_number' => $asset->serial_number,
                'rx_power' => (float) $asset->last_rx_power,
                'level' => (float) $asset->last_rx_power < self::CRITICAL_DBM ? 'critical' : 'warning',
            ])->all();

        return [
            'count' => $weak()->count(),
            'critical' => $weak()->where('last_rx_power', '<', self::CRITICAL_DBM)->count(),
            'items' => $items,
        ];
    }

    /**
     * Hal-hal yang menunggu tindakan; tiap butir hanya muncul untuk yang berhak menanganinya.
     *
     * @return list<array{key: string, label: string, value: int, tone: 'red'|'amber'|'blue'|'green', href: string, hint: string|null}>
     */
    private function attention(User $user, CarbonImmutable $now): array
    {
        $items = [];

        if ($user->can(Permissions::OUTAGES_MANAGE)) {
            $open = Outage::query()->where('status', OutageStatus::Open);
            $latest = (clone $open)->latest()->value('title');
            $items[] = ['key' => 'outages', 'label' => 'Gangguan aktif', 'value' => (clone $open)->count(), 'tone' => 'red', 'href' => '/outages', 'hint' => $latest];
        }

        if ($user->can(Permissions::CUSTOMERS_VIEW)) {
            $items[] = [
                'key' => 'promises',
                'label' => 'Janji bayar jatuh tempo',
                'value' => Customer::query()->where('status', CustomerStatus::Active)->whereNotNull('promise_to_pay_until')->whereDate('promise_to_pay_until', '<=', $now->toDateString())->count(),
                'tone' => 'amber',
                'href' => '/customers',
                'hint' => 'Hari ini atau terlewat, belum diisolir',
            ];
            $items[] = [
                'key' => 'new_customers',
                'label' => 'Pemasangan baru bulan ini',
                'value' => Customer::query()->where('installed_on', '>=', $now->startOfMonth()->toDateString())->where('installed_on', '<', $now->startOfMonth()->addMonth()->toDateString())->count(),
                'tone' => 'green',
                'href' => '/customers',
                'hint' => null,
            ];
        }

        if ($user->can(Permissions::SETTINGS_MANAGE)) {
            $items[] = [
                'key' => 'whatsapp',
                'label' => 'Pesan WhatsApp gagal (24 jam)',
                'value' => WhatsappMessage::query()->where('status', WhatsappMessageStatus::Failed)->where('created_at', '>=', $now->subDay())->count(),
                'tone' => 'blue',
                'href' => '/settings/integrations',
                'hint' => null,
            ];
        }

        if ($user->can(Permissions::CUSTOMERS_VIEW)) {
            $items[] = [
                'key' => 'no_whatsapp',
                'label' => 'Pelanggan tanpa nomor WhatsApp',
                'value' => Customer::query()->where('status', '!=', CustomerStatus::Inactive)->where(fn ($query) => $query->whereNull('whatsapp')->orWhere('whatsapp', ''))->count(),
                'tone' => 'amber',
                'href' => '/customers?kontak=tanpa-wa',
                'hint' => 'Tidak menerima tagihan dan pemberitahuan',
            ];
        }

        return $items;
    }

    /**
     * @return list<array{description: string, causer: string, log: string|null, at: string}>
     */
    private function activity(): array
    {
        return Activity::query()
            ->with('causer')
            ->latest('id')
            ->limit(8)
            ->get()
            ->map(fn (Activity $activity): array => [
                'description' => (string) $activity->description,
                'causer' => $activity->causer?->name ?? 'Sistem',
                'log' => $activity->log_name,
                'at' => $activity->created_at->toIso8601String(),
            ])->all();
    }
}
