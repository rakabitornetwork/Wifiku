import { cn } from '@/lib/utils';

import { HeroStill } from './HeroStill';
import { useLandingScene } from './useLandingScene';

const loadHeroScene = () => import('./heroScene').then(({ createHeroScene }) => createHeroScene);

/** Desa fiber 3D di hero. three.js baru diunduh setelah halaman tampil dan hanya bila perangkatnya kuat. */
export function HeroVillage() {
    const { containerRef, isReady } = useLandingScene(loadHeroScene);

    return (
        <div className="pointer-events-none absolute inset-0">
            <HeroStill className={cn('transition-opacity duration-700', isReady && 'opacity-0')} />
            <div ref={containerRef} className={cn('absolute inset-0 overflow-hidden transition-opacity duration-700', !isReady && 'opacity-0')} />
        </div>
    );
}
