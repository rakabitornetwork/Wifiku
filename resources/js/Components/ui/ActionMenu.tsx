import { type LucideIcon, MoreHorizontal } from 'lucide-react';
import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import { Button } from '@/Components/ui/Button';
import { cn } from '@/lib/utils';

const tones = {
    sky: 'from-sky-500 to-indigo-600',
    emerald: 'from-emerald-500 to-teal-700',
    violet: 'from-violet-500 to-indigo-600',
    amber: 'from-amber-500 to-orange-600',
    rose: 'from-rose-500 to-red-700',
};

export type ActionItem = { label: string; icon: LucideIcon; tone: keyof typeof tones; onSelect: () => void };

/** Jarak (px) menu dari tombol dan dari tepi layar. */
const GAP = 6;
const EDGE = 8;

/**
 * Tombol "⋯" berisi aksi sekunder satu baris tabel. Di desktop menu menempel pada tombol; di HP muncul sebagai kartu
 * di tengah layar. Dipasang di <body> agar tidak terpotong oleh tabel yang bisa digulir.
 */
export function ActionMenu({ title, items }: { title: string; items: ActionItem[] }) {
    const [open, setOpen] = useState(false);
    const [sheet, setSheet] = useState(false);
    const [position, setPosition] = useState<CSSProperties>({});
    const trigger = useRef<HTMLButtonElement>(null);
    const panel = useRef<HTMLDivElement>(null);

    const toggle = () => {
        setSheet(window.matchMedia('(max-width: 639px)').matches);
        setOpen((current) => !current);
    };

    useLayoutEffect(() => {
        if (!open || sheet || !trigger.current || !panel.current) {
            setPosition({});

            return;
        }

        const anchor = trigger.current.getBoundingClientRect();
        const height = panel.current.offsetHeight;
        // Ke bawah tombol; bila tidak muat, ke atasnya.
        const below = anchor.bottom + GAP;
        const top = below + height > window.innerHeight - EDGE ? Math.max(EDGE, anchor.top - height - GAP) : below;

        setPosition({ top, right: Math.max(EDGE, document.documentElement.clientWidth - anchor.right) });
    }, [open, sheet, items.length]);

    useEffect(() => {
        if (!open) {
            return;
        }

        const close = () => setOpen(false);
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                close();
                trigger.current?.focus();
            }
        };
        const onPointerDown = (event: PointerEvent) => {
            const target = event.target as Node;

            if (!panel.current?.contains(target) && !trigger.current?.contains(target)) {
                close();
            }
        };

        document.addEventListener('keydown', onKeyDown);
        panel.current?.querySelector('button')?.focus({ preventScroll: true });

        if (sheet) {
            document.body.style.overflow = 'hidden';
        } else {
            // Menu desktop memakai posisi tetap, jadi ditutup saat halaman bergerak daripada tertinggal dari tombolnya.
            document.addEventListener('pointerdown', onPointerDown);
            window.addEventListener('resize', close);
            window.addEventListener('scroll', close, true);
        }

        return () => {
            document.removeEventListener('keydown', onKeyDown);
            document.removeEventListener('pointerdown', onPointerDown);
            window.removeEventListener('resize', close);
            window.removeEventListener('scroll', close, true);

            if (sheet) {
                document.body.style.overflow = '';
            }
        };
    }, [open, sheet]);

    if (items.length === 0) {
        return null;
    }

    return (
        <>
            <Button ref={trigger} variant="outline" size="icon" className="size-8" onClick={toggle} aria-expanded={open} aria-label={`Aksi lain untuk ${title}`}>
                <MoreHorizontal className="size-4" />
            </Button>
            {open &&
                createPortal(
                    <>
                        {sheet && <div className="fixed inset-0 z-40 animate-backdrop-in bg-black/40 backdrop-blur-sm" onClick={() => setOpen(false)} />}
                        {/* Pembungkus untuk menengahkan kartu di HP; animasi kartu memakai transform, jadi tidak bisa digeser dengan translate. */}
                        <div className={sheet ? 'pointer-events-none fixed inset-0 z-40 flex items-center justify-center p-6' : 'contents'}>
                            <div
                                ref={panel}
                                style={position}
                                className={cn(
                                    'animate-fade-in rounded-2xl border bg-card p-2 text-left shadow-xl',
                                    sheet ? 'pointer-events-auto max-h-full w-full max-w-xs overflow-y-auto' : 'fixed z-40 w-max max-w-xs min-w-60',
                                )}
                            >
                                <div className="truncate border-b px-2.5 pt-1 pb-2 text-sm font-semibold">{title}</div>
                                <div className="mt-2 flex flex-col gap-0.5">
                                    {items.map(({ label, icon: Icon, tone, onSelect }) => (
                                        <button
                                            key={label}
                                            type="button"
                                            className={cn('flex w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 text-left text-sm font-medium transition hover:bg-muted', tone === 'rose' && 'text-destructive')}
                                            onClick={() => {
                                                setOpen(false);
                                                onSelect();
                                            }}
                                        >
                                            <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-white shadow-sm', tones[tone])}>
                                                <Icon className="size-4" />
                                            </span>
                                            {label}
                                        </button>
                                    ))}
                                </div>
                            </div>
                        </div>
                    </>,
                    document.body,
                )}
        </>
    );
}
