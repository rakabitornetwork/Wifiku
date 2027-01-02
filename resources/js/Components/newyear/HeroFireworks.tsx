import { useMemo } from 'react';

import type { BurstArea } from './fireworks';
import { FireworksCanvas } from './FireworksCanvas';

const SKY: BurstArea = { x: [0.14, 0.86], y: [0.14, 0.5] };
const PHOTO: BurstArea = { x: [0.55, 0.95], y: [0.1, 0.5] };

/** Kembang api di langit belakang desa 3D, dengan angka tahun yang sesekali terbentuk di atasnya. */
export function HeroFireworks({ year, onPhoto = false }: { year: number; onPhoto?: boolean }) {
    const text = useMemo(() => (onPhoto ? { value: String(year), x: 0.78, y: 0.24, width: 0.26 } : { value: String(year), x: 0.5, y: 0.2, width: 0.44 }), [year, onPhoto]);

    return onPhoto ? (
        <FireworksCanvas area={PHOTO} text={text} alwaysDark className="inset-0 -z-10 size-full" />
    ) : (
        <FireworksCanvas area={SKY} text={text} className="-top-16 left-1/2 -z-10 h-full w-[116%] -translate-x-1/2 [mask-image:linear-gradient(transparent,black_8%,black_70%,transparent)] lg:-top-24 lg:w-[128%]" />
    );
}
