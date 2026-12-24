import { Link } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CalendarClock, CheckCircle2, ChevronRight, Activity, BarChart3, BellRing, Megaphone, MessageSquareWarning, SignalLow, TrendingUp, Wallet, PhoneOff, Radio, Ticket, UserPlus, WifiOff, type LucideIcon } from 'lucide-react';

import { Card, CardHeader } from '@/Components/ui/Card';
import { type RevenueBySource, revenueSources } from '@/lib/revenue';
import { cn, formatBytes, formatRupiah } from '@/lib/utils';

export type UsageRow = { name: string; code: string | null; router: string | null; download: number; upload: number; total: number };

export type Widgets = {
    finance?: { trend: (RevenueBySource & { month: string; revenue: number; expenses: number; net_profit: number })[]; current: RevenueBySource & { revenue: number; expenses: number; net_profit: number }; revenue_change: number | null };
    collection?: { billed: number; collected: number; invoices: number; paid_invoices: number; percent: number };
    overdue?: { count: number; total: number; items: { invoice_number: string; customer: string; customer_code: string; outstanding: number; days_late: number; mitra: string | null }[] };
    upcoming?: { count: number; total: number; items: { invoice_number: string; customer: string; outstanding: number; due_in_days: number; mitra: string | null }[] };
    pppoe_offline?: { tracked: number; offline: number; routers: { name: string; offline: number; tracked: number }[]; items: { name: string; code: string; router: string | null; since: string | null }[] };
    usage_ranking?: Record<'day' | 'week' | 'month', { idle: number; top: UsageRow[]; bottom: UsageRow[] }>;
    voucher_today?: { count: number; revenue: number; yesterday_revenue: number; revenue_change: number | null; top_profiles: { name: string; count: number }[] };
    weak_signal?: { count: number; critical: number; items: { customer: string; serial_number: string; rx_power: number; level: 'warning' | 'critical' }[] };
    attention?: { key: string; label: string; value: number; tone: 'red' | 'amber' | 'blue' | 'green'; href: string; hint: string | null }[];
    activity?: { description: string; causer: string; log: string | null; at: string }[];
};

/** "Rp 1,2 jt" / "Rp 150 rb": ringkas agar muat di sumbu grafik dan kartu kecil. */
export function compactRupiah(value: number): string {
    const abs = Math.abs(value);
    const sign = value < 0 ? '-' : '';
    const fmt = (n: number) => n.toLocaleString('id-ID', { maximumFractionDigits: 1 });

    if (abs >= 1_000_000_000) {
        return `${sign}Rp ${fmt(abs / 1_000_000_000)} M`;
    }

    if (abs >= 1_000_000) {
        return `${sign}Rp ${fmt(abs / 1_000_000)} jt`;
    }

    if (abs >= 1_000) {
        return `${sign}Rp ${fmt(abs / 1_000)} rb`;
    }

    return `${sign}Rp ${fmt(abs)}`;
}

function timeAgo(iso: string): string {
    const seconds = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));

    if (seconds < 60) {
        return 'baru saja';
    }

    const units: [number, string][] = [[60, 'menit'], [3600, 'jam'], [86400, 'hari']];
    let label = 'menit';
    let divisor = 60;

    for (const [size, name] of units) {
        if (seconds >= size) {
            divisor = size;
            label = name;
        }
    }

    return `${Math.floor(seconds / divisor)} ${label} lalu`;
}

function EmptyNote({ icon: Icon = CheckCircle2, children }: { icon?: LucideIcon; children: React.ReactNode }) {
    return (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 py-10 text-center text-sm text-muted-foreground">
            <Icon className="size-7 text-emerald-500" />
            {children}
        </div>
    );
}

function ViewAll({ href, children }: { href: string; children: React.ReactNode }) {
    return (
        <Link href={href} className="flex items-center justify-center gap-1 border-t px-6 py-3 text-sm font-semibold text-primary transition hover:bg-accent/50">
            {children} <ChevronRight className="size-4" />
        </Link>
    );
}

const monthLabel = (month: string) => new Date(`${month}-01T00:00:00`).toLocaleDateString('id-ID', { month: 'short' });

/** Nilai 0 → target dengan easing (untuk angka yang menyertai animasi lingkaran); langsung final bila reduced motion. */
function useCountUp(target: number, duration = 900): number {
    const [value, setValue] = useState(0);

    useEffect(() => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            setValue(target);

            return;
        }

        let frame = 0;
        const start = performance.now();
        const tick = (now: number) => {
            const progress = Math.min(1, (now - start) / duration);
            setValue(Math.round(target * (1 - Math.pow(1 - progress, 3))));

            if (progress < 1) {
                frame = requestAnimationFrame(tick);
            }
        };
        frame = requestAnimationFrame(tick);

        return () => cancelAnimationFrame(frame);
    }, [target, duration]);

    return value;
}

/** Tinggi minimum dan jarak antar tumpukan, supaya sumber bernilai kecil tidak tampak seperti garis. */
const MIN_SEGMENT = 6;
const SEGMENT_GAP = 2;

/** Susunan batang pendapatan dari bawah ke atas; sumber bernilai nol dilewati. */
function stackSegments(row: RevenueBySource, toHeight: (value: number) => number) {
    let offset = 0;

    return revenueSources
        .filter((source) => row[source.key] > 0)
        .map((source) => {
            const segment = { source, offset, height: Math.max(MIN_SEGMENT, toHeight(row[source.key])) };
            offset += segment.height + SEGMENT_GAP;

            return segment;
        });
}

export function FinanceWidget({ data }: { data: NonNullable<Widgets['finance']> }) {
    const max = Math.max(1, ...data.trend.flatMap((row) => [row.revenue, row.expenses]));
    const empty = data.trend.every((row) => row.revenue === 0 && row.expenses === 0);
    const W = 600;
    const H = 230;
    const top = 24;
    const bottom = 30;
    const left = 58;
    const plot = H - top - bottom;
    const group = (W - left) / data.trend.length;
    const barWidth = Math.min(26, group / 3);
    const y = (value: number) => top + plot - (value / max) * plot;
    const change = data.revenue_change;
    const profitable = data.current.net_profit >= 0;

    return (
        <Card className="flex min-w-0 flex-col lg:col-span-2">
            <CardHeader
                tone="blue"
                icon={<TrendingUp />}
                title="Pendapatan dan pengeluaran"
                description="Enam bulan terakhir, uang yang benar-benar diterima."
                action={
                    <Link href="/reports/profit-loss" className="text-sm font-semibold whitespace-nowrap text-white hover:underline">
                        Laporan lengkap
                    </Link>
                }
            />
            <div className="grid gap-x-8 gap-y-4 px-4 pt-5 sm:px-6 md:grid-cols-3 [&>div]:min-w-0">
                <div>
                    <div className="text-xs text-muted-foreground">Pendapatan bulan ini</div>
                    <div className="num mt-1 flex flex-wrap items-baseline gap-x-2 text-xl font-semibold tracking-tight sm:text-2xl">
                        {formatRupiah(data.current.revenue)}
                        {change !== null && (
                            <span className={cn('inline-flex items-center text-xs font-semibold', change >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
                                {change >= 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
                                {Math.abs(change).toLocaleString('id-ID')}%
                            </span>
                        )}
                    </div>
                    {change !== null && <div className="mt-0.5 text-xs text-muted-foreground">dibanding bulan lalu</div>}
                    <ul className="mt-2 space-y-0.5 text-xs">
                        {revenueSources
                            .filter((source) => source.key === 'pppoe' || source.key === 'vouchers' || data.current[source.key] > 0)
                            .map((source) => (
                                <li key={source.key} className="flex items-center gap-1.5">
                                    <span className="size-2 shrink-0 rounded-sm" style={{ background: source.color }} />
                                    <span className="text-muted-foreground">{source.label}</span>
                                    <span className="num ml-auto font-semibold">{formatRupiah(data.current[source.key])}</span>
                                </li>
                            ))}
                    </ul>
                </div>
                <div>
                    <div className="text-xs text-muted-foreground">Pengeluaran bulan ini</div>
                    <div className="num mt-1 text-xl font-semibold tracking-tight sm:text-2xl">{formatRupiah(data.current.expenses)}</div>
                </div>
                <div>
                    <div className="text-xs text-muted-foreground">{profitable ? 'Laba bersih' : 'Rugi bersih'}</div>
                    <div className={cn('num mt-1 text-xl font-semibold tracking-tight sm:text-2xl', profitable ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>{formatRupiah(Math.abs(data.current.net_profit))}</div>
                </div>
            </div>

            <div className="px-4 pt-4 pb-5">
                <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Grafik pendapatan dan pengeluaran enam bulan terakhir" className="h-auto w-full">
                    {[0, 0.25, 0.5, 0.75, 1].map((step) => (
                        <g key={step}>
                            <line x1={left} x2={W} y1={y(max * step)} y2={y(max * step)} className="stroke-border" strokeDasharray={step === 0 ? undefined : '3 4'} />
                            <text x={left - 8} y={y(max * step) + 4} textAnchor="end" className="fill-muted-foreground text-[11px]">
                                {step === 0 ? '0' : compactRupiah(max * step).replace('Rp ', '')}
                            </text>
                        </g>
                    ))}
                    {data.trend.map((row, index) => {
                        const x = left + group * index + group / 2;

                        return (
                            <g key={row.month}>
                                {stackSegments(row, (value) => (value / max) * plot).map(({ source, height, offset }) => (
                                    <rect key={source.key} x={x - barWidth - 2} y={top + plot - offset - height} width={barWidth} height={height} rx={Math.min(3, height / 2)} fill={source.color} className="animate-bar-grow" style={{ animationDelay: `${index * 90}ms` }}>
                                        <title>{`${monthLabel(row.month)}: ${source.label} ${formatRupiah(row[source.key])}`}</title>
                                    </rect>
                                ))}
                                <rect x={x + 2} y={y(row.expenses)} width={barWidth} height={Math.max(0, top + plot - y(row.expenses))} rx={5} className="animate-bar-grow fill-rose-400" style={{ animationDelay: `${index * 90 + 60}ms` }}>
                                    <title>{`${monthLabel(row.month)}: pengeluaran ${formatRupiah(row.expenses)}`}</title>
                                </rect>
                                <text x={x} y={H - 8} textAnchor="middle" className={cn('text-[12px]', index === data.trend.length - 1 ? 'fill-foreground font-semibold' : 'fill-muted-foreground')}>
                                    {monthLabel(row.month)}
                                </text>
                            </g>
                        );
                    })}
                    {empty && (
                        <text x={(W + left) / 2} y={top + plot / 2} textAnchor="middle" className="fill-muted-foreground text-[13px]">
                            Belum ada pemasukan atau pengeluaran tercatat
                        </text>
                    )}
                </svg>
                <div className="mt-2 flex flex-wrap justify-center gap-x-5 gap-y-1 text-xs text-muted-foreground">
                    {revenueSources.map((source) => (
                        <span key={source.key} className="flex items-center gap-1.5">
                            <span className="size-2.5 rounded-sm" style={{ background: source.color }} /> {source.label}
                        </span>
                    ))}
                    <span className="flex items-center gap-1.5">
                        <span className="size-2.5 rounded-sm bg-rose-400" /> Pengeluaran
                    </span>
                </div>
            </div>
        </Card>
    );
}

export function CollectionWidget({ data }: { data: NonNullable<Widgets['collection']> }) {
    const radius = 54;
    const circumference = 2 * Math.PI * radius;
    const [drawn, setDrawn] = useState(false);
    const shownPercent = useCountUp(data.percent);

    // Lingkaran mulai kosong lalu terisi setelah tampil, agar transisi stroke-dashoffset berjalan.
    useEffect(() => {
        const frame = requestAnimationFrame(() => setDrawn(true));

        return () => cancelAnimationFrame(frame);
    }, []);
    const tone = data.invoices === 0 ? 'stroke-muted-foreground/40' : data.percent >= 80 ? 'stroke-emerald-500' : data.percent >= 50 ? 'stroke-amber-500' : 'stroke-rose-500';
    const text = data.invoices === 0 ? 'text-muted-foreground' : data.percent >= 80 ? 'text-emerald-600 dark:text-emerald-400' : data.percent >= 50 ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400';

    return (
        <Card className="flex min-w-0 flex-col">
            <CardHeader tone="green" icon={<Wallet />} title="Penagihan bulan ini" description="Tagihan yang terbit bulan ini dan sudah tertagih." />
            <div className="flex flex-1 flex-col items-center justify-center px-6 py-6">
                <div className="relative size-40">
                    <svg viewBox="0 0 140 140" className="size-full -rotate-90" aria-hidden="true">
                        <circle cx="70" cy="70" r={radius} fill="none" strokeWidth="13" className="stroke-muted" />
                        <circle cx="70" cy="70" r={radius} fill="none" strokeWidth="13" strokeLinecap="round" className={cn('transition-[stroke-dashoffset] duration-1000 ease-out motion-reduce:transition-none', tone)} strokeDasharray={circumference} strokeDashoffset={circumference * (1 - (drawn ? Math.min(100, data.percent) : 0) / 100)} />
                    </svg>
                    <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span className={cn('num text-4xl font-semibold tracking-tight', text)}>{data.invoices === 0 ? '–' : `${shownPercent}%`}</span>
                        <span className="text-xs text-muted-foreground">tertagih</span>
                    </div>
                </div>
                {data.invoices === 0 ? (
                    <p className="mt-4 text-center text-sm text-muted-foreground">Belum ada tagihan terbit bulan ini.</p>
                ) : (
                    <dl className="mt-5 grid w-full grid-cols-2 gap-3 text-center">
                        <div className="rounded-xl bg-muted p-3">
                            <dt className="text-xs text-muted-foreground">Tertagih</dt>
                            <dd className="num mt-0.5 text-sm font-semibold">{compactRupiah(data.collected)}</dd>
                        </div>
                        <div className="rounded-xl bg-muted p-3">
                            <dt className="text-xs text-muted-foreground">Total tagihan</dt>
                            <dd className="num mt-0.5 text-sm font-semibold">{compactRupiah(data.billed)}</dd>
                        </div>
                        <p className="col-span-2 text-xs text-muted-foreground">
                            {data.paid_invoices} dari {data.invoices} invoice sudah lunas
                        </p>
                    </dl>
                )}
            </div>
        </Card>
    );
}

export function OverdueWidget({ data }: { data: NonNullable<Widgets['overdue']> }) {
    return (
        <Card className="flex min-w-0 flex-col">
            <CardHeader tone="red" icon={<AlertTriangle />} title="Tagihan terlambat" description={data.count > 0 ? `${data.count} invoice · ${formatRupiah(data.total)}` : 'Lewat jatuh tempo dan belum lunas.'} />
            {data.items.length === 0 ? (
                <EmptyNote>Tidak ada tagihan yang terlambat.</EmptyNote>
            ) : (
                <>
                    <ul className="flex-1 divide-y divide-border/70">
                        {data.items.map((item) => (
                            <li key={item.invoice_number} className="row-in flex items-center justify-between gap-3 px-6 py-3 text-sm">
                                <div className="min-w-0">
                                    <div className="truncate font-semibold">{item.customer}</div>
                                    <div className="num truncate text-xs text-muted-foreground">
                                        {item.invoice_number}
                                        {item.mitra && <span className="ml-1.5 font-sans font-medium text-indigo-600 dark:text-indigo-400">· Mitra {item.mitra}</span>}
                                    </div>
                                </div>
                                <div className="shrink-0 text-right">
                                    <div className="num font-semibold">{compactRupiah(item.outstanding)}</div>
                                    <div className={cn('text-xs font-semibold', item.days_late > 14 ? 'text-rose-600 dark:text-rose-400' : 'text-amber-600 dark:text-amber-400')}>{item.days_late} hari</div>
                                </div>
                            </li>
                        ))}
                    </ul>
                    <ViewAll href="/invoices?status=unpaid">Lihat semua tagihan</ViewAll>
                </>
            )}
        </Card>
    );
}

export function WeakSignalWidget({ data }: { data: NonNullable<Widgets['weak_signal']> }) {
    return (
        <Card className="flex min-w-0 flex-col">
            <CardHeader tone="amber" icon={<SignalLow />} title="Sinyal ONT bermasalah" description={data.count > 0 ? `${data.count} ONT di bawah -25 dBm${data.critical > 0 ? ` · ${data.critical} kritis` : ''}` : 'ONT dengan redaman terburuk.'} />
            {data.items.length === 0 ? (
                <EmptyNote>Semua sinyal ONT yang terbaca dalam batas baik.</EmptyNote>
            ) : (
                <>
                    <ul className="flex-1 divide-y divide-border/70">
                        {data.items.map((item) => (
                            <li key={item.serial_number} className="row-in flex items-center justify-between gap-3 px-6 py-3 text-sm">
                                <div className="min-w-0">
                                    <div className="truncate font-semibold">{item.customer}</div>
                                    <div className="num truncate text-xs text-muted-foreground">{item.serial_number}</div>
                                </div>
                                <span className={cn('num shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset', item.level === 'critical' ? 'bg-rose-500/12 text-rose-700 ring-rose-500/25 dark:text-rose-300' : 'bg-amber-500/14 text-amber-700 ring-amber-500/30 dark:text-amber-300')}>
                                    {item.rx_power.toFixed(2)} dBm
                                </span>
                            </li>
                        ))}
                    </ul>
                    <ViewAll href="/monitoring">Buka monitoring</ViewAll>
                </>
            )}
        </Card>
    );
}

const attentionIcons: Record<string, LucideIcon> = { outages: Megaphone, promises: CalendarClock, new_customers: UserPlus, whatsapp: MessageSquareWarning, no_whatsapp: PhoneOff };
const attentionTone = {
    red: 'bg-rose-500/12 text-rose-600 dark:text-rose-300',
    amber: 'bg-amber-500/14 text-amber-600 dark:text-amber-300',
    blue: 'bg-sky-500/12 text-sky-600 dark:text-sky-300',
    green: 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300',
} as const;

export function AttentionWidget({ items }: { items: NonNullable<Widgets['attention']> }) {
    return (
        <Card className="flex min-w-0 flex-col">
            <CardHeader tone="default" icon={<BellRing />} title="Perlu perhatian" description="Yang menunggu tindakan Anda hari ini." />
            <ul className="divide-y divide-border/70">
                {items.map((item) => {
                    const Icon = attentionIcons[item.key] ?? AlertTriangle;
                    const quiet = item.value === 0;

                    return (
                        <li key={item.key} className="row-in">
                            <Link href={item.href} className="flex items-center gap-3 px-6 py-3.5 transition hover:bg-accent/50">
                                <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl', quiet ? 'bg-muted text-muted-foreground' : attentionTone[item.tone])}>
                                    <Icon className="size-[18px]" />
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-semibold">{item.label}</span>
                                    {item.hint && !quiet && <span className="block truncate text-xs text-muted-foreground">{item.hint}</span>}
                                </span>
                                <span className={cn('num text-2xl font-semibold tracking-tight', quiet && 'text-muted-foreground/60')}>{item.value}</span>
                            </Link>
                        </li>
                    );
                })}
            </ul>
        </Card>
    );
}

export function ActivityWidget({ items }: { items: NonNullable<Widgets['activity']> }) {
    return (
        <Card className="flex min-w-0 flex-col">
            <CardHeader
                tone="slate"
                icon={<Activity />}
                title="Aktivitas terbaru"
                description="Perubahan terakhir yang dilakukan tim."
                action={
                    <Link href="/audit-log" className="text-sm font-semibold whitespace-nowrap text-white hover:underline">
                        Audit log
                    </Link>
                }
            />
            {items.length === 0 ? (
                <EmptyNote icon={Radio}>Belum ada aktivitas tercatat.</EmptyNote>
            ) : (
                <ul className="divide-y divide-border/70">
                    {items.map((item, index) => (
                        <li key={`${item.at}-${index}`} className="row-in flex items-center gap-3 px-6 py-3 text-sm">
                            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">{item.causer.slice(0, 1).toUpperCase()}</span>
                            <span className="min-w-0 flex-1">
                                <span className="block truncate font-medium">{item.description}</span>
                                <span className="block truncate text-xs text-muted-foreground">
                                    {item.causer}
                                    {item.log && ` · ${item.log}`}
                                </span>
                            </span>
                            <span className="shrink-0 text-xs whitespace-nowrap text-muted-foreground">{timeAgo(item.at)}</span>
                        </li>
                    ))}
                </ul>
            )}
        </Card>
    );
}

const dueLabel = (days: number) => (days <= 0 ? 'Hari ini' : days === 1 ? 'Besok' : `${days} hari lagi`);

export function UpcomingWidget({ data }: { data: NonNullable<Widgets['upcoming']> }) {
    return (
        <Card className="flex min-w-0 flex-col">
            <CardHeader tone="amber" icon={<CalendarClock />} title="Jatuh tempo 3 hari ke depan" description={data.count > 0 ? `${data.count} invoice · ${formatRupiah(data.total)}` : 'Tagihan yang segera jatuh tempo.'} />
            {data.items.length === 0 ? (
                <EmptyNote icon={CalendarClock}>Tidak ada tagihan yang jatuh tempo dalam 3 hari ke depan.</EmptyNote>
            ) : (
                <>
                    <ul className="flex-1 divide-y divide-border/70">
                        {data.items.map((item) => (
                            <li key={item.invoice_number} className="row-in flex items-center justify-between gap-3 px-6 py-3 text-sm">
                                <div className="min-w-0">
                                    <div className="truncate font-semibold">{item.customer}</div>
                                    <div className="num truncate text-xs text-muted-foreground">
                                        {item.invoice_number}
                                        {item.mitra && <span className="ml-1.5 font-sans font-medium text-indigo-600 dark:text-indigo-400">· Mitra {item.mitra}</span>}
                                    </div>
                                </div>
                                <div className="shrink-0 text-right">
                                    <div className="num font-semibold">{compactRupiah(item.outstanding)}</div>
                                    <div className={cn('text-xs font-semibold', item.due_in_days <= 0 ? 'text-rose-600 dark:text-rose-400' : item.due_in_days === 1 ? 'text-amber-600 dark:text-amber-400' : 'text-sky-600 dark:text-sky-400')}>{dueLabel(item.due_in_days)}</div>
                                </div>
                            </li>
                        ))}
                    </ul>
                    <ViewAll href="/invoices?status=unpaid">Lihat semua tagihan</ViewAll>
                </>
            )}
        </Card>
    );
}

/** 135 menit menjadi "2 jam 15 mnt"; 3000 menit menjadi "2 hari 2 jam". Hanya dua satuan terbesar agar singkat. */
function humanDuration(minutes: number): string {
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor((minutes % 1440) / 60);
    const mins = minutes % 60;

    if (days > 0) {
        return hours > 0 ? `${days} hari ${hours} jam` : `${days} hari`;
    }

    if (hours > 0) {
        return mins > 0 ? `${hours} jam ${mins} mnt` : `${hours} jam`;
    }

    return `${mins} mnt`;
}

function offlineFor(since: string | null): string {
    if (!since) {
        return 'Lama belum diketahui';
    }

    const minutes = Math.max(1, Math.round((Date.now() - new Date(since).getTime()) / 60000));

    return `Putus ${humanDuration(minutes)}`;
}

export function PppoeOfflineWidget({ data }: { data: NonNullable<Widgets['pppoe_offline']> }) {
    return (
        <Card className="flex min-w-0 flex-col">
            <CardHeader
                tone="red"
                icon={<WifiOff />}
                title="Pelanggan terputus"
                description={data.tracked === 0 ? 'Menunggu pembacaan sesi PPPoE dari router.' : data.offline > 0 ? `${data.offline} dari ${data.tracked} pelanggan aktif tidak punya sesi PPPoE` : `${data.tracked} pelanggan aktif terpantau`}
            />
            {data.items.length === 0 ? (
                <EmptyNote>{data.tracked === 0 ? 'Belum ada data sesi.' : 'Semua pelanggan aktif tersambung.'}</EmptyNote>
            ) : (
                <>
                    {data.routers.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 border-b px-6 py-3">
                            {data.routers.map((router) => (
                                <span key={router.name} className="num rounded-full bg-rose-500/12 px-2.5 py-1 text-xs font-semibold text-rose-600 dark:text-rose-300">
                                    {router.name}: {router.offline}/{router.tracked}
                                </span>
                            ))}
                        </div>
                    )}
                    <ul className="flex-1 divide-y divide-border/70">
                        {data.items.map((item) => (
                            <li key={item.code} className="row-in flex items-center gap-3 px-6 py-3 text-sm">
                                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-rose-500/12 text-rose-600 dark:text-rose-300">
                                    <WifiOff className="size-[18px]" />
                                </span>
                                <div className="min-w-0 flex-1">
                                    <div className="truncate font-semibold">{item.name}</div>
                                    <div className="num truncate text-xs text-muted-foreground">
                                        {item.code}
                                        {item.router ? ` · ${item.router}` : ''}
                                    </div>
                                </div>
                                <span className="shrink-0 text-right text-xs font-semibold whitespace-nowrap text-rose-600 dark:text-rose-400">{offlineFor(item.since)}</span>
                            </li>
                        ))}
                    </ul>
                    <ViewAll href="/customers/offline">Lihat semua yang terputus</ViewAll>
                </>
            )}
        </Card>
    );
}

const usagePeriods = [
    { key: 'day', label: 'Harian', caption: 'hari ini' },
    { key: 'week', label: 'Mingguan', caption: 'minggu ini (Senin sampai sekarang)' },
    { key: 'month', label: 'Bulanan', caption: 'bulan ini' },
] as const;

function UsageList({ title, rows, tone }: { title: string; rows: UsageRow[]; tone: 'high' | 'low' }) {
    const max = Math.max(1, ...rows.map((row) => row.total));

    return (
        <div className="min-w-0">
            <div className={cn('flex items-center gap-1.5 px-6 pt-4 pb-2 text-xs font-semibold', tone === 'high' ? 'text-indigo-700 dark:text-indigo-300' : 'text-emerald-700 dark:text-emerald-300')}>
                {tone === 'high' ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />} {title}
            </div>
            {rows.length === 0 ? (
                <p className="px-6 pb-5 text-sm text-muted-foreground">Belum ada data pemakaian.</p>
            ) : (
                <ul className="divide-y divide-border/70">
                    {rows.map((row, index) => (
                        <li key={`${row.code}-${index}`} className="row-in px-6 py-2.5 text-sm">
                            <div className="flex items-center justify-between gap-3">
                                <span className="min-w-0 truncate font-medium">
                                    <span className="num mr-2 text-xs text-muted-foreground">{index + 1}</span>
                                    {row.name}
                                </span>
                                <span className="num shrink-0 font-semibold whitespace-nowrap">{formatBytes(row.total)}</span>
                            </div>
                            <div className="mt-1 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                                <span className="num truncate">{[row.code, row.router].filter(Boolean).join(' · ')}</span>
                                <span className="num shrink-0 whitespace-nowrap">
                                    ↓ {formatBytes(row.download)} · ↑ {formatBytes(row.upload)}
                                </span>
                            </div>
                            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-muted">
                                <div className={cn('h-full rounded-full', tone === 'high' ? 'bg-indigo-500' : 'bg-emerald-500')} style={{ width: `${Math.max(3, (row.total / max) * 100)}%` }} />
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

export function UsageRankingWidget({ data }: { data: NonNullable<Widgets['usage_ranking']> }) {
    const [period, setPeriod] = useState<'day' | 'week' | 'month'>('day');
    const current = usagePeriods.find((item) => item.key === period)!;
    const ranking = data[period];

    return (
        <Card className="flex min-w-0 flex-col">
            <CardHeader
                tone="cyan"
                icon={<BarChart3 />}
                title="Pemakaian bandwidth"
                description={`Pelanggan dengan pemakaian tertinggi dan terendah ${current.caption}.${ranking.idle > 0 ? ` ${ranking.idle} pelanggan aktif belum memakai sama sekali.` : ''}`}
                action={
                    <div className="inline-flex rounded-lg border border-white/25 bg-white/15 p-0.5" role="tablist" aria-label="Periode">
                        {usagePeriods.map((item) => (
                            <button
                                key={item.key}
                                type="button"
                                role="tab"
                                aria-selected={period === item.key}
                                onClick={() => setPeriod(item.key)}
                                className={cn('rounded-md px-3 py-1 text-xs font-semibold transition', period === item.key ? 'bg-white text-slate-900 shadow-xs' : 'text-white/80 hover:text-white')}
                            >
                                {item.label}
                            </button>
                        ))}
                    </div>
                }
            />
            <div className="grid gap-x-2 md:grid-cols-2 md:divide-x">
                <UsageList title="Tertinggi" rows={ranking.top} tone="high" />
                <UsageList title="Terendah (yang memakai)" rows={ranking.bottom} tone="low" />
            </div>
        </Card>
    );
}

export function VoucherTodayWidget({ data }: { data: NonNullable<Widgets['voucher_today']> }) {
    const change = data.revenue_change;
    const topMax = Math.max(1, ...data.top_profiles.map((row) => row.count));

    return (
        <Card className="flex min-w-0 flex-col">
            <CardHeader tone="violet" icon={<Ticket />} title="Penjualan voucher hari ini" description="Voucher yang dipakai login pertama hari ini." />
            <div className="flex-1 px-6 py-5">
                <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
                    <div>
                        <div className="num text-4xl font-semibold tracking-tight">{data.count}</div>
                        <div className="text-xs text-muted-foreground">voucher terjual</div>
                    </div>
                    <div className="text-right">
                        <div className="num text-xl font-semibold tracking-tight">{formatRupiah(data.revenue)}</div>
                        {change !== null ? (
                            <div className={cn('inline-flex items-center text-xs font-semibold', change >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
                                {change >= 0 ? <ArrowUpRight className="size-3.5" /> : <ArrowDownRight className="size-3.5" />}
                                {Math.abs(change).toLocaleString('id-ID')}% dari kemarin
                            </div>
                        ) : (
                            <div className="text-xs text-muted-foreground">{data.yesterday_revenue === 0 ? 'Kemarin belum ada penjualan' : ''}</div>
                        )}
                    </div>
                </div>

                {data.top_profiles.length === 0 ? (
                    <div className="mt-5 flex items-center gap-2 rounded-xl bg-muted px-4 py-3 text-sm text-muted-foreground">
                        <Ticket className="size-4" /> Belum ada voucher terjual hari ini.
                    </div>
                ) : (
                    <ul className="mt-5 space-y-3">
                        {data.top_profiles.map((row) => (
                            <li key={row.name} className="row-in">
                                <div className="flex justify-between gap-3 text-sm">
                                    <span className="truncate font-medium">{row.name}</span>
                                    <span className="num shrink-0 font-semibold">{row.count}</span>
                                </div>
                                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted">
                                    <div className="h-full rounded-full bg-violet-500" style={{ width: `${Math.max(6, (row.count / topMax) * 100)}%` }} />
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </Card>
    );
}
