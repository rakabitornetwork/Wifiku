import { router } from '@inertiajs/react';
import { CheckCircle2, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';

import { cn } from '@/lib/utils';
import type { Toast } from '@/types';

type Item = Toast & { id: number };

/** Menampilkan flash `toast` dari server pada setiap respons Inertia. */
export function Toaster() {
    const [items, setItems] = useState<Item[]>([]);

    useEffect(() => {
        return router.on('flash', (event) => {
            const toast = event.detail.flash.toast;

            if (!toast) {
                return;
            }

            const id = Date.now() + Math.random();
            setItems((current) => [...current, { ...toast, id }]);
            window.setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), 4500);
        });
    }, []);

    useEffect(() => {
        const onToast = (event: Event) => {
            const toast = (event as CustomEvent<Toast>).detail;
            const id = Date.now() + Math.random();
            setItems((current) => [...current, { ...toast, id }]);
            window.setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), 3000);
        };

        window.addEventListener('app:toast', onToast);

        return () => window.removeEventListener('app:toast', onToast);
    }, []);

    return (
        <div className="pointer-events-none fixed top-4 right-4 z-[60] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2" aria-live="polite">
            {items.map((item) => (
                <div
                    key={item.id}
                    role={item.type === 'error' ? 'alert' : 'status'}
                    className={cn(
                        'pointer-events-auto flex animate-fade-in items-start gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium shadow-lg',
                        item.type === 'success'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-950/80 dark:text-emerald-100'
                            : 'border-rose-200 bg-rose-50 text-rose-900 dark:border-rose-500/30 dark:bg-rose-950/80 dark:text-rose-100',
                    )}
                >
                    {item.type === 'success' ? (
                        <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                        <XCircle className="mt-0.5 size-4 shrink-0 text-rose-600 dark:text-rose-400" />
                    )}
                    <span>{item.message}</span>
                </div>
            ))}
        </div>
    );
}
