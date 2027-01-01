import { type PointerEvent, useEffect, useMemo, useState } from 'react';

import { useLandingScene } from '@/Components/landing/hero3d/useLandingScene';
import { useBox } from '@/Components/landing/useBox';
import { type RevenueBySource, revenueSources } from '@/lib/revenue';
import { cn, formatRupiah } from '@/lib/utils';

import { BarsStill } from './finance3d/BarsStill';
import { type ChartLayout, layoutChart } from './finance3d/layout';

const loadFinanceScene = () => import('./finance3d/financeScene').then(({ createFinanceScene }) => createFinanceScene);

export type FinanceMonth = RevenueBySource & { month: string; revenue: number; expenses: number };

const EXPENSE_COLOR = '#fb7185';
const STEPS = [0, 0.25, 0.5, 0.75, 1];
/** Lama animasi tumbuh gambar diam; 3D baru menggantikannya setelah selesai agar tidak meloncat. */
const INTRO_MS = 1400;

const TOOLTIP_WIDTH = 232;
/** Di bawah lebar ini tooltip tampil di atas grafik supaya tidak menutupi batangnya. */
const NARROW_WIDTH = 560;

/** Di samping bulan yang ditunjuk, tetapi tidak pernah keluar dari grafik di layar sempit. */
function tooltipLeft({ box, left, group }: ChartLayout, month: number): number {
    const start = left + group * month;
    const isRightHalf = start + group / 2 > (left + box.width) / 2;

    return Math.max(0, Math.min(box.width - TOOLTIP_WIDTH, isRightHalf ? start - TOOLTIP_WIDTH : start + group));
}

const monthLabel = (month: string, style: 'short' | 'long' = 'short') => new Date(`${month}-01T00:00:00`).toLocaleDateString('id-ID', style === 'long' ? { month: 'long', year: 'numeric' } : { month: 'short' });
const percent = (value: number, total: number) => `${((value / total) * 100).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%`;

export function FinanceChart({ trend, formatTick }: { trend: FinanceMonth[]; formatTick: (value: number) => string }) {
    const [boxRef, box] = useBox();
    const { containerRef, scene, isReady } = useLandingScene(loadFinanceScene, '300px');
    const [introDone, setIntroDone] = useState(false);
    const [active, setActive] = useState<number | null>(null);
    const max = Math.max(1, ...trend.flatMap((row) => [row.revenue, row.expenses]));
    const empty = trend.every((row) => row.revenue === 0 && row.expenses === 0);
    const layout = useMemo(
        () =>
            box &&
            layoutChart(
                box,
                trend.map((row) => ({
                    income: revenueSources.map(({ key, color }) => ({ key, color, value: row[key] })),
                    expense: [{ key: 'expenses', color: EXPENSE_COLOR, value: row.expenses }],
                })),
                max,
            ),
        [box, trend, max],
    );
    const show3d = isReady && introDone;

    useEffect(() => {
        const timer = setTimeout(() => setIntroDone(true), INTRO_MS);

        return () => clearTimeout(timer);
    }, []);

    useEffect(() => {
        if (scene && layout) {
            scene.setLayout(layout);
        }
    }, [scene, layout]);

    const followPointer = (event: PointerEvent<HTMLDivElement>) => {
        const { left, width } = event.currentTarget.getBoundingClientRect();
        scene?.setPointer(((event.clientX - left) / width) * 2 - 1);
    };
    const release = () => {
        scene?.setPointer(null);
        setActive(null);
    };
    const row = active === null ? undefined : trend[active];

    return (
        <div className="px-4 pt-4 pb-5">
            <div ref={boxRef} className="relative h-52 w-full sm:h-64" onPointerMove={followPointer} onPointerLeave={release}>
                {layout && (
                    <svg viewBox={`0 0 ${layout.box.width} ${layout.box.height}`} aria-hidden="true" className="absolute inset-0 size-full">
                        {active !== null && <rect x={layout.left + layout.group * active} y={layout.top} width={layout.group} height={layout.plot} rx={6} className="fill-accent/60" />}
                        {STEPS.map((step) => {
                            const y = layout.floor - layout.plot * step;

                            return (
                                <g key={step}>
                                    <line x1={layout.left} x2={layout.box.width} y1={y} y2={y} className="stroke-border" strokeDasharray={step === 0 ? undefined : '3 4'} />
                                    <text x={layout.left - 8} y={y + 4} textAnchor="end" className="num fill-muted-foreground text-[11px]">
                                        {step === 0 ? '0' : formatTick(max * step)}
                                    </text>
                                </g>
                            );
                        })}
                        {trend.map(({ month }, index) => (
                            <text key={month} x={layout.left + layout.group * (index + 0.5)} y={layout.box.height - 8} textAnchor="middle" className={cn('text-[12px]', index === trend.length - 1 ? 'fill-foreground font-semibold' : 'fill-muted-foreground')}>
                                {monthLabel(month)}
                            </text>
                        ))}
                        {!show3d && <BarsStill layout={layout} />}
                        {empty && (
                            <text x={(layout.box.width + layout.left) / 2} y={layout.top + layout.plot / 2} textAnchor="middle" className="fill-muted-foreground text-[13px]">
                                Belum ada pemasukan atau pengeluaran tercatat
                            </text>
                        )}
                    </svg>
                )}
                <div ref={containerRef} aria-hidden="true" className={cn('pointer-events-none absolute inset-0 overflow-hidden', !show3d && 'opacity-0')} />
                {layout && (
                    <div className="absolute inset-y-0 right-0 flex" style={{ left: layout.left }}>
                        {trend.map((item, index) => (
                            <button
                                key={item.month}
                                type="button"
                                aria-label={`${monthLabel(item.month, 'long')}: ${revenueSources
                                    .filter(({ key }) => item[key] > 0)
                                    .map(({ key, label }) => `${label} ${formatRupiah(item[key])}, `)
                                    .join('')}pendapatan ${formatRupiah(item.revenue)}, pengeluaran ${formatRupiah(item.expenses)}`}
                                className="h-full flex-1 cursor-default rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                onPointerEnter={() => setActive(index)}
                                onFocus={() => setActive(index)}
                                onBlur={() => setActive(null)}
                            />
                        ))}
                    </div>
                )}
                {layout && row && active !== null && (
                    <div
                        aria-hidden="true"
                        className={cn('pointer-events-none absolute z-10 rounded-lg border bg-card p-3 text-xs shadow-lg', layout.box.width < NARROW_WIDTH ? 'bottom-full' : 'top-0')}
                        style={{ left: tooltipLeft(layout, active), width: TOOLTIP_WIDTH }}
                    >
                        <div className="mb-1.5 font-semibold">{monthLabel(row.month, 'long')}</div>
                        <ul className="space-y-1">
                            {revenueSources
                                .filter(({ key }) => row[key] > 0)
                                .map(({ key, label, color }) => (
                                    <TooltipRow key={key} color={color} label={`${label} (${percent(row[key], row.revenue)})`} value={row[key]} />
                                ))}
                            <TooltipRow label="Total pendapatan" value={row.revenue} />
                            <TooltipRow color={EXPENSE_COLOR} label="Pengeluaran" value={row.expenses} />
                        </ul>
                    </div>
                )}
            </div>
            <div className="mt-2 flex flex-wrap justify-center gap-x-5 gap-y-1 text-xs text-muted-foreground">
                {[...revenueSources, { key: 'expenses', label: 'Pengeluaran', color: EXPENSE_COLOR }].map(({ key, label, color }) => (
                    <span key={key} className="flex items-center gap-1.5">
                        <span className="size-2.5 rounded-sm" style={{ background: color }} /> {label}
                    </span>
                ))}
            </div>
        </div>
    );
}

function TooltipRow({ color, label, value }: { color?: string; label: string; value: number }) {
    return (
        <li className="flex items-center gap-1.5">
            {color && <span className="size-2 shrink-0 rounded-sm" style={{ background: color }} />}
            <span className="text-muted-foreground">{label}</span>
            <span className="num ml-auto font-semibold whitespace-nowrap">{formatRupiah(value)}</span>
        </li>
    );
}
