import { Link, router } from '@inertiajs/react';
import { ChevronDown, LogOut, Moon, Sun, UserRound } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { Avatar } from '@/Components/ui/Avatar';
import { useOnline } from '@/Hooks/useOnline';
import { useTheme } from '@/Hooks/useTheme';
import { cn } from '@/lib/utils';

type Props = { name: string; role: string; avatarUrl?: string | null };

const item = 'flex w-full cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 text-sm font-medium transition hover:bg-muted';
const iconBox = 'flex size-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br text-white shadow-sm';

/**
 * Satu kapsul profil di navbar: status koneksi tampil sebagai titik pada foto, sedangkan tema, akun, dan keluar
 * berada di dalam menu agar navbar tidak penuh deretan tombol.
 */
export function UserMenu({ name, role, avatarUrl }: Props) {
    const [open, setOpen] = useState(false);
    const root = useRef<HTMLDivElement>(null);
    const online = useOnline();
    const { theme, toggleTheme } = useTheme();
    const status = online ? 'Live, terhubung ke server' : 'Offline, koneksi internet terputus';

    useEffect(() => {
        if (!open) {
            return;
        }

        const closeOutside = (event: PointerEvent) => {
            if (!root.current?.contains(event.target as Node)) {
                setOpen(false);
            }
        };
        const closeOnEscape = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setOpen(false);
            }
        };

        document.addEventListener('pointerdown', closeOutside);
        document.addEventListener('keydown', closeOnEscape);

        return () => {
            document.removeEventListener('pointerdown', closeOutside);
            document.removeEventListener('keydown', closeOnEscape);
        };
    }, [open]);

    return (
        <div ref={root} className="relative">
            <button
                type="button"
                onClick={() => setOpen((current) => !current)}
                aria-expanded={open}
                aria-label={`Menu akun ${name}. Status: ${status}`}
                className={cn(
                    'flex cursor-pointer items-center gap-2.5 rounded-full border border-border/60 bg-card/70 p-1 shadow-sm transition hover:border-primary/40 hover:bg-card hover:shadow-md sm:pr-3',
                    open && 'border-primary/50 bg-card shadow-md',
                )}
            >
                <span className="relative rounded-full bg-gradient-to-br from-indigo-500 via-sky-400 to-emerald-400 p-[2px]">
                    <span className="block rounded-full bg-card p-[2px]">
                        <Avatar name={name} url={avatarUrl} />
                    </span>
                    <span className={cn('absolute right-0 bottom-0 size-3 rounded-full border-2 border-card', online ? 'bg-emerald-500' : 'bg-red-500')} />
                </span>
                <span className="hidden text-left leading-tight sm:block">
                    <span className="block text-sm font-semibold">{name}</span>
                    <span className="block text-[11px] font-medium text-primary">{role}</span>
                </span>
                <ChevronDown className={cn('hidden size-4 text-muted-foreground transition-transform sm:block', open && 'rotate-180')} />
            </button>

            {open && (
                <div className="absolute top-full right-0 z-30 mt-2 w-64 animate-fade-in rounded-2xl border bg-card p-2 shadow-xl">
                    <div className="border-b px-2.5 pt-1 pb-2.5">
                        <div className="truncate text-sm font-semibold">{name}</div>
                        <div className={cn('mt-0.5 flex items-center gap-1.5 text-[11px] font-medium', online ? 'text-emerald-600 dark:text-emerald-400' : 'text-destructive')} role="status">
                            <span className={cn('size-2 rounded-full', online ? 'bg-emerald-500' : 'bg-red-500')} />
                            {status}
                        </div>
                    </div>
                    <div className="mt-2 flex flex-col gap-0.5">
                        <Link href="/profil" className={item} onClick={() => setOpen(false)}>
                            <span className={cn(iconBox, 'from-sky-500 to-indigo-600')}>
                                <UserRound className="size-4" />
                            </span>
                            Akun saya
                        </Link>
                        <button type="button" className={item} onClick={toggleTheme}>
                            <span className={cn(iconBox, theme === 'dark' ? 'from-amber-400 to-orange-500' : 'from-violet-500 to-indigo-600')}>
                                {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
                            </span>
                            {theme === 'dark' ? 'Mode terang' : 'Mode gelap'}
                        </button>
                        <button type="button" className={cn(item, 'text-destructive')} onClick={() => router.post('/logout')}>
                            <span className={cn(iconBox, 'from-rose-500 to-red-700')}>
                                <LogOut className="size-4" />
                            </span>
                            Keluar
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
