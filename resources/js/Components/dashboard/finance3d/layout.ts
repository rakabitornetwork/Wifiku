export type Box = { width: number; height: number };
export type Part = { key: string; color: string; value: number };
/** Satu batang; y dihitung dari garis nol ke atas, semuanya dalam piksel layar. */
export type Bar = { id: string; month: number; x: number; parts: (Part & { y: number; height: number })[]; height: number; lidColor: string };
export type ChartLayout = { box: Box; left: number; top: number; floor: number; plot: number; group: number; barWidth: number; depth: number; bars: Bar[] };

const TOP = 20;
const BOTTOM = 30;
const LEFT = 46;
const MAX_BAR_WIDTH = 24;

/** Kemiringan sisi dalam batang terhadap kedalamannya, saat tidak disentuh kursor. */
export const REST_TILT = 0.9;
export const RISE = 0.5;

/** Tinggi tiap bagian murni sebanding dengan nilainya: tanpa tinggi minimum dan tanpa jarak antar tumpukan. */
function stack(parts: Part[], toHeight: (value: number) => number) {
    let y = 0;

    return parts
        .filter((part) => part.value > 0)
        .map((part) => {
            const placed = { ...part, y, height: toHeight(part.value) };
            y += placed.height;

            return placed;
        });
}

export function layoutChart(box: Box, months: { income: Part[]; expense: Part[] }[], max: number): ChartLayout {
    const plot = Math.max(1, box.height - TOP - BOTTOM);
    const group = Math.max(1, box.width - LEFT) / Math.max(1, months.length);
    const barWidth = Math.min(MAX_BAR_WIDTH, group * 0.27);
    const gap = barWidth * 0.4;
    const toHeight = (value: number) => (value / max) * plot;

    const bars = months.flatMap(({ income, expense }, month) => {
        const center = LEFT + group * (month + 0.5);

        return [
            { id: `${month}-income`, x: center - gap / 2 - barWidth, parts: stack(income, toHeight) },
            { id: `${month}-expense`, x: center + gap / 2, parts: stack(expense, toHeight) },
        ]
            .filter(({ parts }) => parts.length > 0)
            .map(({ id, x, parts }) => ({
                id,
                month,
                x,
                parts,
                height: parts.reduce((sum, part) => sum + part.height, 0),
                // Tutup batang mengikuti bagian terbesar, supaya sumber kecil di puncak tidak tampak lebih besar dari nilainya.
                lidColor: parts.reduce((largest, part) => (part.value > largest.value ? part : largest)).color,
            }));
    });

    return { box, left: LEFT, top: TOP, floor: TOP + plot, plot, group, barWidth, depth: barWidth * 0.6, bars };
}
