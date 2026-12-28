import { type RefObject, useLayoutEffect, useRef, useState } from 'react';

type Box = { width: number; height: number };

/** Ukuran elemen dalam piksel, diperbarui saat ukurannya berubah; null sebelum terukur. */
export function useBox(): [RefObject<HTMLDivElement | null>, Box | null] {
    const ref = useRef<HTMLDivElement>(null);
    const [box, setBox] = useState<Box | null>(null);

    useLayoutEffect(() => {
        const element = ref.current;
        if (!element) {
            return;
        }
        const measure = () => setBox({ width: element.clientWidth, height: element.clientHeight });
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);

        return () => observer.disconnect();
    }, []);

    return [ref, box];
}
