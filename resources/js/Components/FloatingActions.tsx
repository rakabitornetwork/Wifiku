import type { ReactNode } from 'react';

/**
 * Bar aksi (Simpan/Batal) yang menempel di bawah layar saat halaman di-scroll.
 */
export default function FloatingActions({ children, className = '' }: { children: ReactNode; className?: string }) {
    return (
        <div className={`pointer-events-none sticky bottom-14 z-20 flex justify-end ${className}`}>
            <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-slate-200 bg-white/80 p-2 shadow-lg backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/80">
                {children}
            </div>
        </div>
    );
}
