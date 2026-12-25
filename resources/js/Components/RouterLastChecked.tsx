import { formatDate, formatDateTime } from '@/lib/utils';

type Props = {
    status: string;
    lastCheckedAt: string | null;
    offlineSince: string | null;
    lastError: string | null;
};

/** Selisih waktu sampai sekarang, mis. "2 hari 3 jam" atau "5 menit". */
function elapsed(since: string): string {
    const minutes = Math.max(0, Math.floor((Date.now() - new Date(since).getTime()) / 60_000));
    const parts = [
        [Math.floor(minutes / 1440), 'hari'],
        [Math.floor(minutes / 60) % 24, 'jam'],
        [minutes % 60, 'menit'],
    ] as const;
    const text = parts
        .filter(([value]) => value > 0)
        .map(([value, unit]) => `${value} ${unit}`)
        .join(' ');

    return text || 'kurang dari 1 menit';
}

/** Kolom "Terakhir dicek": jam pengecekan dan hasilnya; saat offline ditambah awal dan lama offline serta pesan galatnya. */
export function RouterLastChecked({ status, lastCheckedAt, offlineSince, lastError }: Props) {
    if (status === 'online' && lastCheckedAt) {
        return (
            <div className="min-w-52 space-y-0.5 text-left text-xs">
                <div className="num text-sm">{formatDateTime(lastCheckedAt)}</div>
                <div className="num">Dicek {elapsed(lastCheckedAt)} yang lalu</div>
                <div className="font-medium text-emerald-600 dark:text-emerald-400">Koneksi API berhasil</div>
            </div>
        );
    }

    if (status !== 'offline') {
        return <>{formatDate(lastCheckedAt)}</>;
    }

    return (
        <div className="min-w-52 space-y-0.5 text-left text-xs">
            <div className="num text-sm">{formatDateTime(lastCheckedAt)}</div>
            {offlineSince && (
                <div className="num font-medium text-red-600 dark:text-red-400">
                    Offline sejak {formatDateTime(offlineSince)} ({elapsed(offlineSince)})
                </div>
            )}
            {lastError && <div className="max-w-72 break-words whitespace-normal">{lastError}</div>}
        </div>
    );
}
