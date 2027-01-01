import { type PointerEvent, type ReactNode, useEffect, useState } from 'react';

import { useLandingScene } from '@/Components/landing/hero3d/useLandingScene';
import { cn } from '@/lib/utils';

const loadRingScene = () => import('./collection3d/ringScene').then(({ createRingScene }) => createRingScene);

const RADIUS = 54;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
/** Lama lingkaran datar terisi; cincin 3D baru menggantikannya setelah selesai agar tidak meloncat. */
const INTRO_MS = 1100;

/** Cincin persentase 3D. Lingkaran datar tampil lebih dulu dan dipakai terus bila perangkat tidak menjalankan WebGL. */
export function CollectionRing({ percent, color, children }: { percent: number; color: string; children: ReactNode }) {
    const { containerRef, scene, isReady } = useLandingScene(loadRingScene, '300px');
    const [drawn, setDrawn] = useState(false);
    const [introDone, setIntroDone] = useState(false);
    const show3d = isReady && introDone;
    const share = Math.min(100, percent) / 100;

    // Lingkaran mulai kosong lalu terisi setelah tampil, agar transisi stroke-dashoffset berjalan.
    useEffect(() => {
        const frame = requestAnimationFrame(() => setDrawn(true));
        const timer = setTimeout(() => setIntroDone(true), INTRO_MS);

        return () => {
            cancelAnimationFrame(frame);
            clearTimeout(timer);
        };
    }, []);

    useEffect(() => scene?.setProgress(percent, color), [scene, percent, color]);

    useEffect(() => {
        if (show3d) {
            scene?.setPointer(null);
        }
    }, [scene, show3d]);

    const followPointer = (event: PointerEvent<HTMLDivElement>) => {
        if (!show3d) {
            return;
        }
        const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
        scene?.setPointer({ x: ((event.clientX - left) / width) * 2 - 1, y: ((event.clientY - top) / height) * 2 - 1 });
    };

    return (
        <div className="relative size-44" onPointerMove={followPointer} onPointerLeave={() => show3d && scene?.setPointer(null)}>
            <svg viewBox="0 0 140 140" className={cn('size-full -rotate-90 transition-opacity duration-300', show3d && 'opacity-0')} aria-hidden="true">
                <circle cx="70" cy="70" r={RADIUS} fill="none" strokeWidth="13" className="stroke-muted" />
                {percent > 0 && (
                    <circle
                        cx="70"
                        cy="70"
                        r={RADIUS}
                        fill="none"
                        stroke={color}
                        strokeWidth="13"
                        strokeLinecap="round"
                        className="transition-[stroke-dashoffset] duration-1000 ease-out motion-reduce:transition-none"
                        strokeDasharray={CIRCUMFERENCE}
                        strokeDashoffset={CIRCUMFERENCE * (1 - (drawn ? share : 0))}
                    />
                )}
            </svg>
            <div ref={containerRef} aria-hidden="true" className={cn('pointer-events-none absolute inset-0 overflow-hidden transition-opacity duration-300', !show3d && 'opacity-0')} />
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">{children}</div>
        </div>
    );
}
