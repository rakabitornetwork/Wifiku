import { Lock } from 'lucide-react';

/** Hiasan gembok samar di pojok kanan bawah kartu masuk; induknya harus `relative`. */
export function LockWatermark() {
    return (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
            <Lock className="absolute -right-8 -bottom-8 size-44 -rotate-12 text-primary opacity-[0.07] dark:opacity-10" strokeWidth={1.5} />
        </div>
    );
}
