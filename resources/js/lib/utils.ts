import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
    return twMerge(clsx(inputs));
}

export function formatRupiah(value: number | null | undefined): string {
    return 'Rp ' + new Intl.NumberFormat('id-ID').format(value ?? 0);
}

export function formatNumber(value: number | null | undefined): string {
    return new Intl.NumberFormat('id-ID').format(value ?? 0);
}

export function formatDate(value: string | null | undefined): string {
    if (!value) {
        return '-';
    }

    return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value));
}

export function formatDateTime(value: string | null | undefined): string {
    if (!value) {
        return '-';
    }

    return new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}

export const paymentMethodLabels: Record<string, string> = { cash: 'Tunai (kasir)', gateway: 'Online (QRIS/VA)', transfer: 'Transfer' };

/** 1_500_000_000 menjadi "1,4 GB" (basis 1024). */
export function formatBytes(value: number): string {
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let size = Math.max(0, value);
    let index = 0;

    while (size >= 1024 && index < units.length - 1) {
        size /= 1024;
        index++;
    }

    return `${size.toLocaleString('id-ID', { maximumFractionDigits: index === 0 ? 0 : size >= 100 ? 0 : 1 })} ${units[index]}`;
}

export function formatDuration(minutes: number): string {
    if (minutes % 1440 === 0) {
        return `${minutes / 1440} hari`;
    }

    if (minutes % 60 === 0) {
        return `${minutes / 60} jam`;
    }

    return `${minutes} menit`;
}

/** Lama kejadian dalam dua satuan terbesar: 60 menjadi "1 jam", 135 menjadi "2 jam 15 mnt", 1440 menjadi "1 hari". */
export function formatElapsed(minutes: number, minuteUnit: 'mnt' | 'menit' = 'mnt'): string {
    const days = Math.floor(minutes / 1440);
    const hours = Math.floor((minutes % 1440) / 60);
    const mins = minutes % 60;

    if (days > 0) {
        return hours > 0 ? `${days} hari ${hours} jam` : `${days} hari`;
    }

    if (hours > 0) {
        return mins > 0 ? `${hours} jam ${mins} ${minuteUnit}` : `${hours} jam`;
    }

    return `${mins} ${minuteUnit}`;
}
