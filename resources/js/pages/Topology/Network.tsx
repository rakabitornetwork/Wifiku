import { Link, router as inertia, usePoll } from '@inertiajs/react';
import { Box, LayoutGrid, Maximize, MonitorPlay, Search, X } from 'lucide-react';
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';

import { loadCustomerPopup } from '@/Components/customerPopup';
import { canRun3D, readDeviceSignals } from '@/Components/landing/hero3d/support';
import { HOUSE_STATES } from '@/Components/network3d/colors';
import { type HouseState, houseState, layoutNetwork } from '@/Components/network3d/layout';
import { type CameraFocus, NetworkCanvas } from '@/Components/network3d/NetworkCanvas';
import { NetworkSummary } from '@/Components/network3d/NetworkSummary';
import type { IdentifiedCustomer, NetworkOdp, NetworkRouter } from '@/Components/network3d/types';
import { PageHeader } from '@/Components/PageHeader';
import { TopologyTabs } from '@/Components/TopologyTabs';
import { Button, buttonClass } from '@/Components/ui/Button';
import { Card } from '@/Components/ui/Card';
import { Input, Select } from '@/Components/ui/Field';
import { EmptyState } from '@/Components/ui/Table';
import { useCan } from '@/Hooks/useCan';

type Props = { routers: NetworkRouter[]; odps: NetworkOdp[]; customers: IdentifiedCustomer[] };

const REFRESH_MS = 60_000;
const NARROW_SCREEN = '(max-width: 640px)';

export default function TopologyNetwork({ routers, odps, customers }: Props) {
    const can = useCan();
    const canOpenCustomer = can('customers.view');
    const [mode, setMode] = useState<'3d' | 'summary'>(() => (canRun3D(readDeviceSignals()) ? '3d' : 'summary'));
    const [failed, setFailed] = useState(false);
    const [chosenRouter, setChosenRouter] = useState('');
    const [stateFilter, setStateFilter] = useState<HouseState | ''>('');
    const [search, setSearch] = useState('');
    const [selectedId, setSelectedId] = useState<number | null>(null);
    const [focus, setFocus] = useState<CameraFocus | null>(null);

    const [isNarrow, setIsNarrow] = useState(() => window.matchMedia(NARROW_SCREEN).matches);

    useEffect(() => {
        const query = window.matchMedia(NARROW_SCREEN);
        const update = () => setIsNarrow(query.matches);
        query.addEventListener('change', update);

        return () => query.removeEventListener('change', update);
    }, []);

    usePoll(REFRESH_MS, { only: ['routers', 'odps', 'customers'] });

    // Setelah aplikasi diperbarui, Inertia membuang semua pembaruan berkala; beri tahu daripada diam-diam menampilkan data lama.
    const [isOutdated, setIsOutdated] = useState(false);
    useEffect(
        () =>
            inertia.on('location', (event) => {
                if (event.detail.versionChange) {
                    setIsOutdated(true);
                }
            }),
        [],
    );

    const islands = useMemo(() => layoutNetwork(routers, odps, customers, isNarrow ? 1 : Infinity), [routers, odps, customers, isNarrow]);
    // Router yang dipilih bisa hilang saat data diperbarui; filter kembali ke semua router.
    const routerFilter = islands.some(({ router }) => String(router?.id ?? 'none') === chosenRouter) ? chosenRouter : '';
    const counts = useMemo(() => {
        const result: Record<HouseState, number> = { online: 0, offline: 0, isolated: 0, unknown: 0 };
        customers.forEach((customer) => result[houseState(customer)]++);

        return result;
    }, [customers]);
    const matches = useMemo(() => {
        const term = search.trim().toLowerCase();

        return customers.filter(
            (customer) =>
                (routerFilter === '' || String(customer.router_id ?? 'none') === routerFilter) &&
                (stateFilter === '' || houseState(customer) === stateFilter) &&
                (term === '' || customer.name.toLowerCase().includes(term) || customer.customer_code.toLowerCase().includes(term)),
        );
    }, [customers, routerFilter, stateFilter, search]);
    const visible = useMemo(() => new Set(matches.map((customer) => customer.id)), [matches]);
    const selected = customers.find((customer) => customer.id === selectedId);

    const changeRouter = (value: string) => {
        setChosenRouter(value);
        setFocus({ routerId: value === '' ? undefined : value === 'none' ? null : Number(value) });
    };

    const goToFirstMatch = (event: KeyboardEvent) => {
        if (event.key === 'Enter' && search.trim() !== '' && matches.length > 0) {
            setFocus({ customerId: matches[0].id });
            if (canOpenCustomer) {
                setSelectedId(matches[0].id);
            }
        }
    };

    const isEmpty = islands.length === 0;

    return (
        <>
            <PageHeader
                title="Jaringan 3D"
                description="Kondisi semua router, ODP, dan pelanggan. Letak rumah hanya denah, bukan lokasi sebenarnya."
                actions={
                    can('monitor.view') && (
                        <Link href="/monitor" className={buttonClass('outline')}>
                            <MonitorPlay className="size-4" /> Layar monitor
                        </Link>
                    )
                }
            />
            <TopologyTabs />

            <Card className="overflow-hidden">
                <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
                    <div className="relative w-full sm:w-64">
                        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                        <Input value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={goToFirstMatch} placeholder="Nama atau kode, lalu Enter" aria-label="Cari pelanggan" className="pl-9" />
                    </div>
                    <Select value={routerFilter} onChange={(event) => changeRouter(event.target.value)} aria-label="Router" className="w-full sm:w-48">
                        <option value="">Semua router</option>
                        {islands.map(({ router }) => (
                            <option key={router?.id ?? 'none'} value={router?.id ?? 'none'}>
                                {router?.name ?? 'Tanpa router'}
                            </option>
                        ))}
                    </Select>
                    <Select value={stateFilter} onChange={(event) => setStateFilter(event.target.value as HouseState | '')} aria-label="Status" className="w-full sm:w-44">
                        <option value="">Semua status</option>
                        {HOUSE_STATES.map(({ state, label }) => (
                            <option key={state} value={state}>
                                {label}
                            </option>
                        ))}
                    </Select>
                    <div className="ml-auto flex gap-1" role="group" aria-label="Tampilan">
                        <Button size="sm" variant={mode === '3d' ? 'primary' : 'outline'} aria-pressed={mode === '3d'} onClick={() => { setFailed(false); setMode('3d'); }}>
                            <Box className="size-3.5" /> 3D
                        </Button>
                        <Button size="sm" variant={mode === 'summary' ? 'primary' : 'outline'} aria-pressed={mode === 'summary'} onClick={() => setMode('summary')}>
                            <LayoutGrid className="size-3.5" /> Ringkas
                        </Button>
                    </div>
                </div>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b px-4 py-2 text-xs text-muted-foreground">
                    {HOUSE_STATES.map(({ state, label, color }) => (
                        <span key={state} className="inline-flex items-center gap-1.5">
                            <span className="size-2.5 rounded-[3px] outline-1 outline-white/30" style={{ background: color }} /> {label} <strong className="num text-foreground">{counts[state]}</strong>
                        </span>
                    ))}
                    {matches.length !== customers.length && <span className="num ml-auto" role="status">{matches.length} pelanggan cocok</span>}
                </div>

                {isOutdated && (
                    <div role="alert" className="flex flex-wrap items-center justify-between gap-2 border-b bg-accent px-4 py-2 text-sm text-accent-foreground">
                        Aplikasi baru saja diperbarui, jadi data di halaman ini berhenti diperbarui.
                        <Button size="sm" onClick={() => window.location.reload()}>
                            Muat ulang
                        </Button>
                    </div>
                )}

                {failed && mode === 'summary' && <p className="border-b bg-accent px-4 py-2 text-sm text-accent-foreground">Tampilan 3D tidak bisa dijalankan di perangkat ini, jadi versi ringkas yang ditampilkan.</p>}

                <div className="relative">
                    {isEmpty ? (
                        <EmptyState title="Belum ada router" description="Tambahkan router di menu Manajemen Router, lalu pelanggannya akan tampil di sini." />
                    ) : mode === '3d' ? (
                        <div className="relative h-[65vh] min-h-96 bg-gradient-to-b from-sky-100 to-slate-50 dark:from-slate-950 dark:to-indigo-950">
                            <NetworkCanvas
                                islands={islands}
                                visible={visible}
                                selectedId={selectedId}
                                focus={focus}
                                selectable={canOpenCustomer}
                                onSelect={setSelectedId}
                                onFailed={() => {
                                    setFailed(true);
                                    setMode('summary');
                                }}
                            />
                            <Button size="sm" variant="outline" className="absolute bottom-3 left-3" onClick={() => changeRouter('')}>
                                <Maximize className="size-3.5" /> Lihat semua
                            </Button>
                        </div>
                    ) : (
                        <NetworkSummary islands={islands} visible={visible} selectedId={selectedId} selectable={canOpenCustomer} onSelect={setSelectedId} />
                    )}
                    {selected && <CustomerPanel key={selected.id} customer={selected} isFixed={mode === 'summary'} onClose={() => setSelectedId(null)} />}
                </div>
            </Card>
        </>
    );
}

/** Info pelanggan yang sama dengan popup peta. Selalu berlatar putih karena warna isinya ditulis untuk latar putih. */
function CustomerPanel({ customer, isFixed, onClose }: { customer: IdentifiedCustomer; isFixed: boolean; onClose: () => void }) {
    const panel = useRef<HTMLDivElement>(null);
    const content = useRef<HTMLDivElement>(null);
    const initial = useRef(customer);
    const close = useRef(onClose);
    close.current = onClose;

    useEffect(() => {
        let cancelled = false;
        const opener = document.activeElement;
        panel.current?.focus({ preventScroll: true });
        void loadCustomerPopup(initial.current, {
            setContent: (node) => {
                if (!cancelled) {
                    content.current?.replaceChildren(node);
                }
            },
        });
        const handleKey = (event: globalThis.KeyboardEvent) => event.key === 'Escape' && close.current();
        document.addEventListener('keydown', handleKey);

        return () => {
            cancelled = true;
            document.removeEventListener('keydown', handleKey);
            // Fokus yang tadinya di panel jatuh ke body; kembalikan ke tombol pembukanya.
            if (document.activeElement === document.body && opener instanceof HTMLElement) {
                opener.focus({ preventScroll: true });
            }
        };
    }, []);

    return (
        <div ref={panel} tabIndex={-1} role="dialog" aria-label={`Info ${customer.name}`} className={`${isFixed ? 'fixed right-4 bottom-4 z-40' : 'absolute top-3 right-3'} max-h-[calc(100%-1.5rem)] w-72 max-w-[calc(100%-1.5rem)] overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 text-slate-900 shadow-xl outline-none`}>
            <button type="button" onClick={onClose} aria-label="Tutup" className="absolute top-2 right-2 rounded-md p-1 text-slate-500 hover:bg-slate-100">
                <X className="size-4" />
            </button>
            <div ref={content} className="pr-5 [&_a]:text-indigo-700">
                <strong className="block text-sm">{initial.current.name}</strong>
                <span className="text-xs text-slate-500">Memuat…</span>
            </div>
        </div>
    );
}
