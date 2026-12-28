import type { Plan } from '../types';

export type SpeedPlan = Plan & { download_mbps: number };
export type Flow = { count: number; travelSeconds: number };
/** `progress`: posisi tiap cahaya di kabel (0 = tiang, 1 = rumah); `rate`: laju per detik; `emission`: 1 = saatnya cahaya baru. */
export type Pulses = { progress: number[]; rate: number; emission: number };

const FILE_MEGABITS = 8000;
const FASTEST: Flow = { count: 8, travelSeconds: 1.2 };
const SLOWEST_RATIO = 0.04;
const RATE_EASE = 6;
export const MAX_PULSES = 12;

/** Paket yang kecepatannya terbaca; kosong bila kurang dari dua, karena tidak ada yang bisa dibandingkan. */
export function speedPlans(plans: Plan[]): SpeedPlan[] {
    const readable = plans.filter((plan): plan is SpeedPlan => plan.download_mbps !== null);

    return readable.length < 2 ? [] : readable;
}

export function initialPlan(plans: SpeedPlan[]): SpeedPlan {
    return plans.find((plan) => plan.highlight) ?? plans[0];
}

/** Perkiraan waktu mengunduh berkas 1 GB pada kecepatan penuh. */
export function downloadTime(mbps: number): string {
    const seconds = Math.round(FILE_MEGABITS / mbps);

    if (seconds < 60) {
        return `sekitar ${Math.max(1, seconds)} detik`;
    }

    const minutes = Math.round(seconds / 60);

    if (minutes < 60) {
        return `sekitar ${minutes} menit`;
    }

    const rest = minutes % 60;

    return `sekitar ${Math.floor(minutes / 60)} jam${rest > 0 ? ` ${rest} menit` : ''}`;
}

/** Cahaya yang sampai per detik sebanding dengan kecepatan; bedanya dibagi rata antara laju dan kerapatan. */
export function flow(mbps: number, fastest: number): Flow {
    const ratio = Math.max(SLOWEST_RATIO, mbps / fastest);
    const count = Math.round(FASTEST.count * Math.sqrt(ratio));

    // Laju menutup selisih pembulatan jumlah, supaya perbandingannya tetap tepat.
    return { count, travelSeconds: (count * FASTEST.travelSeconds) / (FASTEST.count * ratio) };
}

/** Cahaya yang sudah tersebar rata di sepanjang kabel. */
export function seedPulses({ count, travelSeconds }: Flow): Pulses {
    return { progress: Array.from({ length: count }, (_, index) => index / count), rate: 1 / travelSeconds, emission: 0 };
}

/** Maju satu bingkai. Ganti paket hanya mengubah laju dan jarak cahaya berikutnya, jadi yang sedang di kabel tidak melompat. */
export function advancePulses(pulses: Pulses, seconds: number, { count, travelSeconds }: Flow): Pulses {
    const rate = pulses.rate + (1 / travelSeconds - pulses.rate) * Math.min(1, seconds * RATE_EASE);
    const progress = pulses.progress.map((value) => value + rate * seconds).filter((value) => value < 1);
    let emission = pulses.emission + rate * seconds * count;

    while (emission >= 1) {
        emission -= 1;
        if (progress.length < MAX_PULSES) {
            progress.push(emission / count);
        }
    }

    return { progress, rate, emission };
}
