import { useEffect, useRef } from 'react';

import { cn } from '@/lib/utils';

import { createFireworks, type FireworksOptions } from './fireworks';

type Props = Pick<FireworksOptions, 'area' | 'text'> & {
    /** Latar selalu gelap, apa pun tema aplikasinya. */
    alwaysDark?: boolean;
    className?: string;
};

/**
 * Hiasan kembang api. Berhenti saat tidak terlihat, dan tidak dijalankan bagi pengguna yang mengurangi gerakan atau
 * menghemat data.
 *
 * @param area,text Harus nilai tetap di tingkat modul atau di-memo.
 */
export function FireworksCanvas({ area, text, alwaysDark = false, className }: Props) {
    const canvasRef = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        const canvas = canvasRef.current;
        const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };

        if (!canvas || connection?.saveData || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            return;
        }

        const root = document.documentElement;
        const isDark = () => alwaysDark || root.classList.contains('dark');
        const fireworks = createFireworks(canvas, { area, text, dark: isDark() });

        if (!fireworks) {
            return;
        }

        let isOnScreen = false;
        const updateRunning = () => fireworks.setRunning(isOnScreen && !document.hidden);
        const screenObserver = new IntersectionObserver((entries) => {
            isOnScreen = entries[entries.length - 1].isIntersecting;
            updateRunning();
        });
        const resizeObserver = new ResizeObserver(() => fireworks.resize());
        const themeObserver = new MutationObserver(() => fireworks.setDark(isDark()));
        screenObserver.observe(canvas);
        resizeObserver.observe(canvas);
        themeObserver.observe(root, { attributeFilter: ['class'] });
        document.addEventListener('visibilitychange', updateRunning);

        return () => {
            screenObserver.disconnect();
            resizeObserver.disconnect();
            themeObserver.disconnect();
            document.removeEventListener('visibilitychange', updateRunning);
            fireworks.dispose();
        };
    }, [area, text, alwaysDark]);

    return <canvas ref={canvasRef} aria-hidden="true" className={cn('pointer-events-none absolute', className)} />;
}
