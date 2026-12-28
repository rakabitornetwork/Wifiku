import { Head, Link, router, usePage, usePoll } from '@inertiajs/react';
import { ArrowLeft, CircleCheck, LogOut, Maximize, Minimize, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';

import { canRun3D, readDeviceSignals } from '@/Components/landing/hero3d/support';
import { HOUSE_STATES } from '@/Components/network3d/colors';
import { type HouseState, houseState, layoutNetwork } from '@/Components/network3d/layout';
import { freshness, nextStop, type Stop, tourStops } from '@/Components/network3d/monitor';
import { NetworkCanvas } from '@/Components/network3d/NetworkCanvas';
import { NetworkSummary } from '@/Components/network3d/NetworkSummary';
import type { NetworkCustomer, NetworkOdp, NetworkRouter } from '@/Components/network3d/types';
import { cn } from '@/lib/utils';

type Alert = { type: 'router_down' | 'odp_outage' | 'mass_drop'; router_id: number | null; label: string; count: number | null; since: string };
type Props = { routers: NetworkRouter[]; odps: NetworkOdp[]; customers: NetworkCustomer[]; alerts: Alert[]; generated_at: string; last_router_check_at: string | null };

const REFRESH_MS = 60_000;
const STOP_MS = 15_000;
const MAX_ALERTS = 5;
const TIME_ZONE = 'Asia/Jakarta';

const dayFormat = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TIME_ZONE });
const timeFormat = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: TIME_ZONE });
const fullTimeFormat = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: TIME_ZONE });
const shortDayFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: TIME_ZONE });

/** Jam saja untuk hari ini, ditambah tanggal bila masalahnya sudah lebih lama. */
function momentText(moment: string, now: Date): string {
    const date = new Date(moment);
    const isToday = shortDayFormat.format(date) === shortDayFormat.format(now);

    return `${isToday ? '' : `${shortDayFormat.format(date)} `}${timeFormat.format(date)}`;
}

function alertText(alert: Alert, now: Date): string {
    if (alert.type === 'router_down') {
        return `Router ${alert.label} mati sejak ${momentText(alert.since, now)}`;
    }

    if (alert.type === 'mass_drop') {
        return `${alert.label}: ${alert.count} pelanggan putus dalam 10 menit terakhir`;
    }

    return `Gangguan di ${alert.label} sejak ${momentText(alert.since, now)}`;
}

/** Jam server yang terus berjalan, dan lama sejak data terakhir diterima; tidak memakai jam TV. */
function useServerClock(generatedAt: string): { now: Date; sinceReceivedMs: number } {
    const received = useRef({ generatedAt, at: performance.now() });
    const [, tick] = useState(0);

    if (received.current.generatedAt !== generatedAt) {
        received.current = { generatedAt, at: performance.now() };
    }

    useEffect(() => {
        const timer = window.setInterval(() => tick((value) => value + 1), 1000);

        return () => window.clearInterval(timer);
    }, []);

    const sinceReceivedMs = performance.now() - received.current.at;

    return { now: new Date(Date.parse(generatedAt) + sinceReceivedMs), sinceReceivedMs };
}

/** Menjaga layar tetap menyala; browser melepas kuncinya tiap kali halaman tersembunyi, jadi diminta ulang. */
function useWakeLock(): void {
    useEffect(() => {
        let lock: WakeLockSentinel | undefined;
        let stopped = false;
        const request = () => {
            if (document.hidden || !('wakeLock' in navigator)) {
                return;
            }
            navigator.wakeLock
                .request('screen')
                .then((sentinel) => {
                    if (stopped) {
                        void sentinel.release();
                    } else {
                        lock = sentinel;
                    }
                })
                .catch(() => {
                    // Ditolak browser (mis. mode hemat daya): layar mengikuti pengaturan TV.
                });
        };
        request();
        document.addEventListener('visibilitychange', request);

        return () => {
            stopped = true;
            document.removeEventListener('visibilitychange', request);
            void lock?.release();
        };
    }, []);
}

export default function TopologyMonitor({ routers, odps, customers, alerts, generated_at, last_router_check_at }: Props) {
    const page = usePage<{ brand?: { name?: string } }>();
    const isMonitorAccount = page.props.auth?.user.roles.includes('Monitor') ?? false;
    const [is3D, setIs3D] = useState(() => canRun3D(readDeviceSignals()));
    const [position, setPosition] = useState<{ stop: Stop; index: number }>({ stop: undefined, index: 0 });
    const [isFullscreen, setIsFullscreen] = useState(false);
    const { now, sinceReceivedMs } = useServerClock(generated_at);

    usePoll(REFRESH_MS, { only: ['routers', 'odps', 'customers', 'alerts', 'generated_at', 'last_router_check_at'] });
    useWakeLock();

    // Server yang sedang bermasalah tidak boleh menutupi TV dengan jendela error; peringatan data macet yang memberi tahu.
    useEffect(() => {
        const stopHttp = router.on('httpException', (event) => event.preventDefault());
        const stopNetwork = router.on('networkError', (event) => event.preventDefault());

        // Setelah aplikasi diperbarui, Inertia membuang semua pembaruan berkala sampai halaman dimuat ulang.
        const stopLocation = router.on('location', (event) => {
            if (event.detail.versionChange) {
                window.location.reload();
            }
        });

        return () => {
            stopHttp();
            stopNetwork();
            stopLocation();
        };
    }, []);

    // Halaman ini tidak pernah digulir; tanpa ini ada garis terang selebar scrollbar di tepi TV.
    useEffect(() => {
        const { style } = document.documentElement;
        style.scrollbarGutter = 'auto';

        return () => {
            style.removeProperty('scrollbar-gutter');
        };
    }, []);

    useEffect(() => {
        const update = () => setIsFullscreen(document.fullscreenElement !== null);
        document.addEventListener('fullscreenchange', update);

        return () => document.removeEventListener('fullscreenchange', update);
    }, []);

    const islands = useMemo(() => layoutNetwork(routers, odps, customers), [routers, odps, customers]);
    const visible = useMemo(() => new Set(customers.map((customer) => customer.id)), [customers]);
    const counts = useMemo(() => {
        const result: Record<HouseState, number> = { online: 0, offline: 0, isolated: 0, unknown: 0 };
        customers.forEach((customer) => result[houseState(customer)]++);

        return result;
    }, [customers]);
    const stops = useMemo(() => tourStops(islands, new Set(alerts.map((alert) => alert.router_id).filter((id) => id !== null))), [islands, alerts]);
    const latestStops = useRef(stops);
    latestStops.current = stops;

    useEffect(() => {
        if (!is3D) {
            return;
        }
        const timer = window.setInterval(() => setPosition((current) => nextStop(latestStops.current, current.stop, current.index)), STOP_MS);

        return () => window.clearInterval(timer);
    }, [is3D]);

    const focus = useMemo(() => ({ routerId: position.stop }), [position]);
    const state = freshness({ sinceReceivedMs, generatedAt: generated_at, lastRouterCheckAt: last_router_check_at });
    const calmText = routers.length === 0 ? 'Belum ada router' : routers.every((item) => item.status === 'online') ? 'Semua router terhubung' : 'Tidak ada masalah terdeteksi';
    const button = 'inline-flex size-10 items-center justify-center rounded-lg text-slate-300 transition hover:bg-white/10 hover:text-white focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:outline-none';

    return (
        <div className="dark flex h-dvh flex-col overflow-hidden bg-slate-950 text-slate-100">
            <Head title="Layar Monitor" />
            <h1 className="sr-only">Layar monitor jaringan</h1>

            {state !== 'ok' && (
                <div role="alert" className="flex items-center gap-3 bg-amber-400 px-6 py-3 text-lg font-semibold text-slate-950 sm:text-2xl">
                    <TriangleAlert className="size-7 shrink-0" />
                    {state === 'no-data'
                        ? `Data tidak diperbarui. Data terakhir ${momentText(generated_at, now)}.`
                        : `Pengecekan router berhenti sejak ${momentText(last_router_check_at ?? generated_at, now)}. Kondisi di layar bisa sudah berubah.`}
                </div>
            )}

            <header className="flex flex-wrap items-center gap-x-8 gap-y-3 px-6 py-4">
                <div className="mr-auto">
                    <div className="text-lg font-semibold sm:text-2xl">{page.props.brand?.name}</div>
                    <div className="text-sm text-slate-400 sm:text-base">{dayFormat.format(now)}</div>
                </div>
                <dl className="order-last flex w-full flex-wrap gap-x-8 gap-y-2 lg:order-none lg:w-auto">
                    {HOUSE_STATES.map(({ state: name, label, color }) => (
                        <div key={name} className="flex items-baseline gap-2">
                            <span className="size-3.5 self-center rounded-[4px] outline-1 outline-white/40" style={{ background: color }} />
                            <dd className="num order-first text-2xl font-semibold sm:text-4xl">{counts[name]}</dd>
                            <dt className="text-sm text-slate-300 sm:text-base">{label}</dt>
                        </div>
                    ))}
                </dl>
                <time className="num text-3xl font-semibold sm:text-5xl">{timeFormat.format(now)}</time>
                <div className="flex gap-1">
                    <button type="button" className={button} aria-label={isFullscreen ? 'Keluar dari layar penuh' : 'Layar penuh'} onClick={() => void (isFullscreen ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch(() => undefined)}>
                        {isFullscreen ? <Minimize className="size-5" /> : <Maximize className="size-5" />}
                    </button>
                    {isMonitorAccount ? (
                        <button type="button" className={button} aria-label="Keluar akun" onClick={() => router.post('/logout')}>
                            <LogOut className="size-5" />
                        </button>
                    ) : (
                        <Link href="/topology/jaringan" className={button} aria-label="Kembali ke Jaringan 3D">
                            <ArrowLeft className="size-5" />
                        </Link>
                    )}
                </div>
            </header>

            <main className="relative min-h-0 flex-1 bg-gradient-to-b from-slate-950 to-indigo-950">
                {is3D ? (
                    <NetworkCanvas islands={islands} visible={visible} selectedId={null} focus={focus} selectable={false} touring alwaysDark onSelect={() => undefined} onFailed={() => setIs3D(false)} />
                ) : (
                    <div className="h-full overflow-y-auto">
                        <NetworkSummary islands={islands} visible={visible} selectedId={null} selectable={false} onSelect={() => undefined} />
                    </div>
                )}
            </main>

            <footer className={cn('flex flex-wrap items-end justify-between gap-x-8 gap-y-2 border-t px-6 py-4', alerts.length > 0 ? 'border-red-500/60 bg-red-950/60' : 'border-white/10')}>
                <ul role="status" className="space-y-1 text-base font-medium sm:text-xl">
                    {alerts.length === 0 && (
                        <li className="flex items-center gap-2.5 text-emerald-300">
                            <CircleCheck className="size-6 shrink-0" /> {calmText}
                        </li>
                    )}
                    {alerts.slice(0, MAX_ALERTS).map((alert) => (
                        <li key={`${alert.type}-${alert.router_id}-${alert.label}-${alert.since}`} className="flex items-center gap-2.5 text-red-100">
                            <TriangleAlert className="size-6 shrink-0 text-red-400" /> {alertText(alert, now)}
                        </li>
                    ))}
                    {alerts.length > MAX_ALERTS && <li className="pl-8.5 text-slate-300">+{alerts.length - MAX_ALERTS} lainnya</li>}
                </ul>
                <span className="num text-sm text-slate-400">Diperbarui {fullTimeFormat.format(new Date(generated_at))}</span>
            </footer>
        </div>
    );
}
