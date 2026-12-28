import { type RefObject, useEffect, useRef, useState } from 'react';

import { canRun3D, readDeviceSignals } from './support';

export interface LandingScene {
    setDark(dark: boolean): void;
    setRunning(running: boolean): void;
    dispose(): void;
}

export interface LandingSceneOptions {
    dark: boolean;
    /** Bingkai pertama sudah tergambar. */
    onReady(): void;
    onLost(): void;
}

/**
 * Siklus hidup adegan 3D di landing: three.js hanya diunduh di perangkat yang kuat, adegan berhenti saat tidak terlihat,
 * dan `scene` kembali null bila 3D gagal sehingga gambar diam dipakai lagi.
 *
 * @param load Harus fungsi tetap di tingkat modul.
 * @param nearMargin Tunda unduhan sampai wadahnya sedekat ini dari layar (mis. "300px"); tanpa nilai langsung diunduh.
 * @param startShare Adegan baru mulai setelah bagian wadah sebesar ini (0..1) terlihat, atau memenuhi layar sebesar itu; untuk adegan yang awalnya tidak boleh terlewat.
 */
export function useLandingScene<T extends LandingScene>(
    load: () => Promise<(container: HTMLElement, options: LandingSceneOptions) => T>,
    nearMargin?: string,
    startShare = 0,
): { containerRef: RefObject<HTMLDivElement | null>; scene: T | null; isReady: boolean } {
    const containerRef = useRef<HTMLDivElement>(null);
    const [scene, setScene] = useState<T | null>(null);
    const [isReady, setIsReady] = useState(false);

    useEffect(() => {
        const container = containerRef.current;

        if (!container || !canRun3D(readDeviceSignals())) {
            return;
        }

        const root = document.documentElement;
        const isDark = () => root.classList.contains('dark');
        let cancelled = false;
        let isOnScreen = false;
        let created: T | undefined;

        const updateRunning = () => created?.setRunning(isOnScreen && !document.hidden);
        const themeObserver = new MutationObserver(() => created?.setDark(isDark()));
        let hasStarted = startShare === 0;
        const screenObserver = new IntersectionObserver(
            (entries) => {
                const entry = entries[entries.length - 1];
                const screenShare = entry.intersectionRect.height / (entry.rootBounds?.height ?? window.innerHeight);
                hasStarted ||= Math.max(entry.intersectionRatio, screenShare) >= startShare;
                isOnScreen = entry.isIntersecting && hasStarted;
                updateRunning();
            },
            { threshold: startShare === 0 ? 0 : [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9] },
        );

        const teardown = () => {
            cancelled = true;
            nearObserver?.disconnect();
            themeObserver.disconnect();
            screenObserver.disconnect();
            document.removeEventListener('visibilitychange', updateRunning);
            created?.dispose();
            created = undefined;
        };

        const fallBackToStill = () => {
            teardown();
            setScene(null);
            setIsReady(false);
        };

        const start = () => {
            load()
                .then((create) => {
                    if (cancelled) {
                        return;
                    }
                    created = create(container, { dark: isDark(), onReady: () => setIsReady(true), onLost: fallBackToStill });
                    setScene(created);
                    themeObserver.observe(root, { attributeFilter: ['class'] });
                    screenObserver.observe(container);
                    document.addEventListener('visibilitychange', updateRunning);
                })
                .catch(() => {
                    if (!cancelled) {
                        fallBackToStill();
                    }
                });
        };

        const nearObserver =
            nearMargin === undefined
                ? undefined
                : new IntersectionObserver(
                      ([entry], observer) => {
                          if (entry.isIntersecting) {
                              observer.disconnect();
                              start();
                          }
                      },
                      { rootMargin: nearMargin },
                  );

        if (nearObserver) {
            nearObserver.observe(container);
        } else {
            start();
        }

        return teardown;
    }, [load, nearMargin, startShare]);

    return { containerRef, scene, isReady };
}
