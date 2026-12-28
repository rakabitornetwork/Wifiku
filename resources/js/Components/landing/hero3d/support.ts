export interface DeviceSignals {
    reducedMotion: boolean;
    saveData: boolean;
    memoryGb?: number;
    cores?: number;
    webgl: boolean;
}

const WEAK_MEMORY_GB = 2;
const WEAK_CORES = 2;
const MAX_DELTA_SECONDS = 0.1;
const SLOW_FRAME_SECONDS = 0.05;
export const FRAME_SAMPLE_SIZE = 60;
const MIN_FRAME_SAMPLES = 10;
const MAX_SAMPLE_SECONDS = 2;

const FIRST_HOUSE_SECONDS = 2;
const HOUSE_INTERVAL_SECONDS = 0.45;
const HOUSE_FADE_SECONDS = 0.5;

/** Perangkat lemah, hemat data, atau pengguna yang mengurangi gerakan cukup mendapat gambar diam. */
export function canRun3D({ reducedMotion, saveData, memoryGb, cores, webgl }: DeviceSignals): boolean {
    const isWeak = (memoryGb !== undefined && memoryGb <= WEAK_MEMORY_GB) || (cores !== undefined && cores <= WEAK_CORES);

    return webgl && !reducedMotion && !saveData && !isWeak;
}

function hasWebgl(): boolean {
    try {
        const context = document.createElement('canvas').getContext('webgl2');
        context?.getExtension('WEBGL_lose_context')?.loseContext();

        return context !== null;
    } catch {
        return false;
    }
}

export function readDeviceSignals(): DeviceSignals {
    const device = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };

    return {
        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        saveData: device.connection?.saveData ?? false,
        memoryGb: device.deviceMemory,
        cores: device.hardwareConcurrency,
        webgl: hasWebgl(),
    };
}

/** Tab yang lama disembunyikan menghasilkan jeda besar; batasi supaya animasi tidak melompat. */
export function clampDelta(seconds: number): number {
    return Math.min(seconds, MAX_DELTA_SECONDS);
}

/** Dinilai setelah 60 bingkai, atau setelah 2 detik supaya perangkat sangat lambat tidak lama tersendat. */
export function isTooSlow(frameSeconds: number[]): boolean {
    const total = frameSeconds.reduce((sum, seconds) => sum + seconds, 0);
    const hasEnoughSamples = frameSeconds.length >= FRAME_SAMPLE_SIZE || (frameSeconds.length >= MIN_FRAME_SAMPLES && total >= MAX_SAMPLE_SECONDS);

    if (!hasEnoughSamples) {
        return false;
    }

    const sorted = [...frameSeconds].sort((a, b) => a - b);

    return sorted[Math.floor(sorted.length / 2)] > SLOW_FRAME_SECONDS;
}

/** Detik saat cahaya fiber pertama kali sampai di rumah ini. */
export function houseArrival(houseIndex: number): number {
    return FIRST_HOUSE_SECONDS + houseIndex * HOUSE_INTERVAL_SECONDS;
}

/** Terang jendela rumah (0..1): menyala bergiliran saat cahaya fiber sampai, lalu tetap menyala. */
export function houseGlow(elapsed: number, houseIndex: number): number {
    return Math.min(1, Math.max(0, (elapsed - houseArrival(houseIndex)) / HOUSE_FADE_SECONDS));
}
