import { Lock } from 'lucide-react';

import { cn } from '@/lib/utils';

import { stateColor, stateLabel } from './colors';
import { houseState, type Island } from './layout';

type Props = { islands: Island[]; visible: Set<number>; selectedId: number | null; selectable: boolean; onSelect: (id: number) => void };

/** Versi 2D dari denah yang sama: untuk HP lemah, keyboard, dan pembaca layar. */
export function NetworkSummary({ islands, visible, selectedId, selectable, onSelect }: Props) {
    return (
        <div className="space-y-6 p-4">
            {islands.map((island) => (
                <section key={island.router?.id ?? 'none'}>
                    <h2 className="flex flex-wrap items-baseline gap-x-2 text-sm font-semibold">
                        {island.router?.name ?? 'Tanpa router'}
                        <span className={cn('num text-xs font-normal', island.router?.status === 'offline' ? 'font-semibold text-red-600 dark:text-red-400' : 'text-muted-foreground')}>
                            {island.router?.status === 'offline' ? 'Router mati' : `${island.online}/${island.total} online`}
                        </span>
                    </h2>
                    {island.groups.map((group) => {
                        const shown = group.houses.filter(({ customer }) => visible.has(customer.id));

                        return shown.length === 0 ? null : (
                            <div key={group.odp?.id ?? 'none'} className="mt-2">
                                <h3 className="text-xs text-muted-foreground">
                                    {group.odp ? `${group.odp.code} · ${group.odp.customers_count}/${group.odp.total_ports} port` : 'Belum ada ODP'}
                                    {(group.odp?.open_outages_count ?? 0) > 0 && <span className="ml-1.5 font-semibold text-red-600 dark:text-red-400">Gangguan</span>}
                                </h3>
                                <div className="mt-1.5 flex flex-wrap gap-1.5">
                                    {shown.map(({ customer }) => {
                                        const state = houseState(customer);
                                        const label = `${customer.name ?? 'Pelanggan'}, ${stateLabel(state)}`;

                                        return (
                                            <button
                                                key={customer.id}
                                                type="button"
                                                title={label}
                                                aria-label={label}
                                                aria-pressed={selectedId === customer.id}
                                                disabled={!selectable}
                                                onClick={() => onSelect(customer.id)}
                                                style={{ background: stateColor(state) }}
                                                className="grid size-7 place-items-center rounded-md ring-offset-2 ring-offset-card outline-1 -outline-offset-1 outline-white/25 focus-visible:ring-2 focus-visible:ring-ring aria-pressed:ring-2 aria-pressed:ring-amber-500"
                                            >
                                                {state === 'isolated' && <Lock className="size-3.5 text-white" aria-hidden="true" />}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        );
                    })}
                    {island.total === 0 && <p className="mt-1 text-xs text-muted-foreground">Belum ada pelanggan.</p>}
                </section>
            ))}
        </div>
    );
}
