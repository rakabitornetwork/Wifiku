import { useEffect, useRef, useState } from 'react';

import { cn } from '@/lib/utils';

import type { HeroScene } from './heroScene';
import { HeroStill } from './HeroStill';
import { canRun3D, readDeviceSignals } from './support';

/** Desa fiber 3D di hero. three.js baru diunduh setelah halaman tampil dan hanya bila perangkatnya kuat. */
export function HeroVillage() {
    const containerRef = useRef<HTMLDivElement>(null);
    const [showScene, setShowScene] = useState(false);

    useEffect(() => {
        const container = containerRef.current;

        if (!container || !canRun3D(readDeviceSignals())) {
            return;
        }

        const root = document.documentElement;
        const isDark = () => root.classList.contains('dark');
        let cancelled = false;
        let isOnScreen = false;
        let scene: HeroScene | undefined;

        const updateRunning = () => scene?.setRunning(isOnScreen && !document.hidden);
        const themeObserver = new MutationObserver(() => scene?.setDark(isDark()));
        const screenObserver = new IntersectionObserver(([entry]) => {
            isOnScreen = entry.isIntersecting;
            updateRunning();
        });

        const teardown = () => {
            cancelled = true;
            themeObserver.disconnect();
            screenObserver.disconnect();
            document.removeEventListener('visibilitychange', updateRunning);
            scene?.dispose();
            scene = undefined;
        };

        const fallBackToStill = () => {
            teardown();
            setShowScene(false);
        };

        import('./heroScene')
            .then(({ createHeroScene }) => {
                if (cancelled) {
                    return;
                }
                scene = createHeroScene(container, { dark: isDark(), onReady: () => setShowScene(true), onLost: fallBackToStill });
                themeObserver.observe(root, { attributeFilter: ['class'] });
                screenObserver.observe(container);
                document.addEventListener('visibilitychange', updateRunning);
            })
            .catch(() => {
                if (!cancelled) {
                    fallBackToStill();
                }
            });

        return teardown;
    }, []);

    return (
        <div className="pointer-events-none absolute inset-0">
            <HeroStill className={cn('transition-opacity duration-700', showScene && 'opacity-0')} />
            <div ref={containerRef} className={cn('absolute inset-0 overflow-hidden transition-opacity duration-700', !showScene && 'opacity-0')} />
        </div>
    );
}
