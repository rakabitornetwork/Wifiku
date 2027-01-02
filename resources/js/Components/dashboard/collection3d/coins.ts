/** Tumpukan setinggi total tagihan terdiri dari sekian koin; tumpukan lain sebanding dengan nilainya. */
export const COINS_IN_TOTAL = 10;

const DROP_SECONDS = 0.5;
const COIN_DELAY = 0.08;
const STACK_DELAY = 0.18;
const HOP_SECONDS = 0.45;
const HOP_COIN_DELAY = 0.05;
const HOP_STACK_DELAY = 0.15;

/** Satu koin: tinggi dasar dan tebalnya sebagai bagian (0..1) dari tumpukan total. */
export type Coin = { y: number; thickness: number };

/** Koin terakhir dibuat lebih tipis sehingga tinggi tumpukan tepat sebanding dengan nilainya, tanpa pembulatan. */
export function coinStack(share: number): Coin[] {
    const height = Math.min(1, Math.max(0, share)) * COINS_IN_TOTAL;
    const count = Math.ceil(height - 1e-6);

    return Array.from({ length: count }, (_, index) => ({ y: index / COINS_IN_TOTAL, thickness: Math.min(1, height - index) / COINS_IN_TOTAL }));
}

/** Sisa jarak jatuh koin: 1 = masih di atas, 0 = sudah di tempatnya; memantul kecil saat mendarat. Null = belum muncul. */
export function dropOffset(elapsed: number, stack: number, coin: number): number | null {
    const progress = (elapsed - stack * STACK_DELAY - coin * COIN_DELAY) / DROP_SECONDS;

    if (progress < 0) {
        return null;
    }

    if (progress >= 1) {
        return 0;
    }

    return progress < 0.7 ? 1 - (progress / 0.7) ** 2 : 0.06 * Math.sin(((progress - 0.7) / 0.3) * Math.PI);
}

/** Lompatan kecil (0..1) yang merambat dari koin bawah ke atas dan dari tumpukan kiri ke kanan. */
export function hopOffset(elapsed: number, stack: number, coin: number): number {
    const progress = (elapsed - stack * HOP_STACK_DELAY - coin * HOP_COIN_DELAY) / HOP_SECONDS;

    return progress <= 0 || progress >= 1 ? 0 : Math.sin(progress * Math.PI);
}

export const DROP_TOTAL_SECONDS = DROP_SECONDS + 2 * STACK_DELAY + (COINS_IN_TOTAL - 1) * COIN_DELAY;
export const HOP_TOTAL_SECONDS = HOP_SECONDS + 2 * HOP_STACK_DELAY + (COINS_IN_TOTAL - 1) * HOP_COIN_DELAY;
