import type { Island } from './layout';

/** Tujuan kamera: id router, `null` = pelanggan tanpa router, `undefined` = seluruh jaringan. */
export type Stop = number | null | undefined;

const NO_DATA_MS = 3 * 60_000;
const CHECKS_STOPPED_MS = 15 * 60_000;

/** Urutan singgah kamera. Router bermasalah disisipkan di antara persinggahan lain, bergantian bila lebih dari satu. */
export function tourStops(islands: Island[], alertRouterIds: Set<number>): Stop[] {
    const idOf = (island: Island) => island.router?.id ?? null;
    const troubled = islands.map(idOf).filter((id): id is number => id !== null && alertRouterIds.has(id));
    const calm = [undefined, ...islands.filter((island) => island.total > 0).map(idOf).filter((id) => id === null || !alertRouterIds.has(id))];

    if (troubled.length === 0) {
        return calm;
    }

    // Cukup panjang supaya setiap router bermasalah kebagian giliran.
    const rounds = Math.max(calm.length, troubled.length);

    return Array.from({ length: rounds }, (_, index) => [calm[index % calm.length], troubled[index % troubled.length]]).flat();
}

/** `index` membedakan persinggahan yang sama yang muncul beberapa kali dalam satu putaran. */
export function nextStop(stops: Stop[], current: Stop, index = stops.indexOf(current)): { stop: Stop; index: number } {
    const position = stops[index] === current && index < stops.length ? index : stops.indexOf(current);
    const next = position === -1 ? 0 : (position + 1) % stops.length;

    return { stop: stops[next], index: next };
}

/** Semua selisih memakai jam server atau lama berjalan, karena jam TV sering salah. */
export function freshness({ sinceReceivedMs, generatedAt, lastRouterCheckAt }: { sinceReceivedMs: number; generatedAt: string; lastRouterCheckAt: string | null }): 'ok' | 'no-data' | 'checks-stopped' {
    if (sinceReceivedMs > NO_DATA_MS) {
        return 'no-data';
    }

    if (lastRouterCheckAt !== null && Date.parse(generatedAt) - Date.parse(lastRouterCheckAt) > CHECKS_STOPPED_MS) {
        return 'checks-stopped';
    }

    return 'ok';
}
