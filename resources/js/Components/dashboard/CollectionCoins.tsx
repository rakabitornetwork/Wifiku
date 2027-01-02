import { useEffect, useState } from 'react';

import { useLandingScene } from '@/Components/landing/hero3d/useLandingScene';
import { cn } from '@/lib/utils';

const loadCoinScene = () => import('./collection3d/coinScene').then(({ createCoinScene }) => createCoinScene);

/** Adegan baru mulai setelah separuhnya terlihat agar koin yang berjatuhan tidak terlewat. */
const START_SHARE = 0.5;

/**
 * Tumpukan koin yang tingginya sebanding dengan nilainya terhadap total. Batang datar dipakai sebelum 3D siap dan
 * seterusnya bila perangkat tidak menjalankan WebGL. Hiasan saja: angkanya ditulis sebagai teks oleh pemanggil.
 */
export function CollectionCoins({ collected, remaining, total }: { collected: number; remaining: number; total: number }) {
    const { containerRef, scene, isReady } = useLandingScene(loadCoinScene, '300px', START_SHARE);
    const [drawn, setDrawn] = useState(false);
    const shareOf = (value: number) => (total > 0 ? value / total : 0);
    const collectedShare = shareOf(collected);
    const remainingShare = shareOf(remaining);

    useEffect(() => {
        const frame = requestAnimationFrame(() => setDrawn(true));

        return () => cancelAnimationFrame(frame);
    }, []);

    // `total` ikut dipantau agar koin jatuh lagi saat router diganti walaupun perbandingannya kebetulan sama.
    useEffect(
        () =>
            scene?.setStacks([
                { share: collectedShare, color: '#10b981' },
                { share: remainingShare, color: '#f59e0b' },
                { share: 1, color: '#3b82f6' },
            ]),
        [scene, collectedShare, remainingShare, total],
    );

    const bars = [
        { share: collectedShare, className: 'bg-emerald-500' },
        { share: remainingShare, className: 'bg-amber-500' },
        { share: 1, className: 'bg-blue-500' },
    ];

    return (
        <div className="relative h-36 w-full" aria-hidden="true" onPointerEnter={() => scene?.hop()}>
            <div className={cn('absolute inset-0 grid grid-cols-3 items-end pt-4 pb-3 transition-opacity duration-300', isReady && 'opacity-0')}>
                {bars.map(({ share, className }) => (
                    <div key={className} className="mx-auto flex h-full w-12 items-end border-b-4 border-muted">
                        <div className={cn('w-full rounded-t-md transition-[height] duration-1000 ease-out motion-reduce:transition-none', className)} style={{ height: `${drawn ? share * 100 : 0}%` }} />
                    </div>
                ))}
            </div>
            <div ref={containerRef} className={cn('pointer-events-none absolute inset-x-0 -top-4 bottom-0 overflow-hidden transition-opacity duration-300 [mask-image:linear-gradient(transparent,black_22px)]', !isReady && 'opacity-0')} />
        </div>
    );
}
