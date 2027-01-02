import { Sparkles, X } from 'lucide-react';
import { useMemo, useState } from 'react';

import type { BurstArea } from './fireworks';
import { FireworksCanvas } from './FireworksCanvas';
import { newYearSeason } from './season';

const AREA: BurstArea = { x: [0.66, 0.95], y: [0.18, 0.6] };
const storageKey = (year: number) => `new-year-banner-${year}`;

function isDismissed(year: number): boolean {
    try {
        return localStorage.getItem(storageKey(year)) === '1';
    } catch {
        return false;
    }
}

/** Ucapan tahun baru di Dashboard; hanya tampil pada musimnya dan bisa ditutup untuk tahun itu. */
export function NewYearBanner({ name }: { name: string }) {
    const [year] = useState(newYearSeason);
    const [open, setOpen] = useState(() => year !== null && !isDismissed(year));
    const text = useMemo(() => ({ value: String(year), x: 0.76, y: 0.46, width: 0.24 }), [year]);

    if (year === null || !open) {
        return null;
    }

    // Nama akun boleh memuat jabatan, mis. "Budi (Kasir)"; ucapan cukup memakai namanya.
    const shortName = name.replace(/\s*\(.*\)\s*$/, '');

    const dismiss = () => {
        setOpen(false);

        try {
            localStorage.setItem(storageKey(year), '1');
        } catch {
            // localStorage tidak tersedia: banner muncul lagi saat halaman dimuat ulang.
        }
    };

    return (
        <section aria-label={`Ucapan tahun baru ${year}`} className="relative isolate mb-6 flex min-h-36 items-center overflow-hidden rounded-2xl bg-gradient-to-r from-slate-950 via-indigo-950 to-violet-900 px-5 py-5 text-white shadow-lg sm:min-h-40 sm:px-8">
            <FireworksCanvas area={AREA} text={text} alwaysDark className="inset-0 -z-10 size-full" />
            <div className="max-w-[17rem] pr-8 sm:max-w-md">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/15 px-2.5 py-1 text-xs font-medium text-amber-200 ring-1 ring-amber-300/30">
                    <Sparkles className="size-3.5" /> Tahun Baru {year}
                </span>
                <p className="mt-3 text-xl leading-tight font-semibold tracking-tight text-balance sm:text-2xl">Selamat Tahun Baru {year}, {shortName}!</p>
                <p className="mt-1.5 text-sm text-white/80">Semoga jaringan selalu stabil dan usaha makin lancar.</p>
            </div>
            <button type="button" onClick={dismiss} aria-label="Tutup ucapan tahun baru" className="absolute top-3 right-3 grid size-9 place-items-center rounded-full bg-white/10 text-white/80 transition hover:bg-white/20 hover:text-white">
                <X className="size-4" />
            </button>
        </section>
    );
}
