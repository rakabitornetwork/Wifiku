import { Link, router, usePage } from '@inertiajs/react';
import { Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';

import { BrandLogo, useBrand } from '@/Components/BrandLogo';
import { Toaster } from '@/Components/Toaster';
import { Button } from '@/Components/ui/Button';
import { PageSkeleton } from '@/Components/ui/Skeleton';
import { UserMenu } from '@/Components/UserMenu';
import { cn } from '@/lib/utils';
import { type NavItem, navigation } from '@/lib/nav';

const STORAGE_KEY = 'sidebar-collapsed';

function readCollapsed(): boolean {
    try {
        return localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
        return false;
    }
}

/** Warna ikon menu yang dipilih per grup (tampil di atas pil putih; versi terang untuk tema gelap). */
const activeIconTone: Record<string, string> = {
    Main: 'text-blue-600 dark:text-blue-300',
    Pelanggan: 'text-emerald-600 dark:text-emerald-300',
    Hotspot: 'text-violet-600 dark:text-violet-300',
    Network: 'text-cyan-600 dark:text-cyan-300',
    'Keuangan & Billing': 'text-amber-600 dark:text-amber-300',
    'Landing Page': 'text-pink-600 dark:text-pink-300',
    Komunikasi: 'text-violet-600 dark:text-violet-300',
    'Sistem & Tim': 'text-rose-600 dark:text-rose-300',
};

function NavLink({ item, collapsed, active, group, onNavigate }: { item: NavItem; collapsed: boolean; active: boolean; group: string; onNavigate: () => void }) {
    const Icon = item.icon;
    const base = 'group relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition';

    if (!item.href) {
        return (
            <div className={cn(base, 'cursor-not-allowed text-white/50 dark:text-slate-500')} title={`${item.label} (segera hadir)`}>
                <Icon className="size-[18px] shrink-0" />
                {!collapsed && (
                    <>
                        <span className="truncate">{item.label}</span>
                        <span className="ml-auto rounded bg-white/20 px-1.5 py-0.5 text-[10px] font-medium text-white dark:bg-white/10 dark:text-slate-300">Segera</span>
                    </>
                )}
            </div>
        );
    }

    return (
        <Link
            href={item.href}
            onClick={onNavigate}
            title={collapsed ? item.label : undefined}
            className={cn(
                base,
                active
                    ? 'bg-white text-[#2e68c0] shadow-md shadow-blue-900/25 dark:bg-white/[0.1] dark:text-white dark:shadow-none dark:before:absolute dark:before:inset-y-2 dark:before:left-0 dark:before:w-[3px] dark:before:rounded-full dark:before:bg-indigo-400'
                    : 'text-white/90 hover:bg-white/15 hover:text-white dark:text-slate-300 dark:hover:bg-white/[0.06]',
            )}
        >
            <Icon className={cn('size-[18px] shrink-0', active && activeIconTone[group])} />
            {!collapsed && <span className="truncate">{item.label}</span>}
        </Link>
    );
}

export function AppLayout({ children }: { children: ReactNode }) {
    const { url, props } = usePage();
    const user = props.auth?.user;
    const brand = useBrand();
    const permissions = user?.permissions ?? [];

    const [collapsed, setCollapsed] = useState(false);
    const [mobileOpen, setMobileOpen] = useState(false);
    const [navigating, setNavigating] = useState(false);

    useEffect(() => setCollapsed(readCollapsed()), []);

    useEffect(() => {
        let timer: number | undefined;

        const offStart = router.on('start', (event) => {
            const visit = event.detail.visit;

            // Prefetch (hover pada Link) berjalan di latar belakang dan tidak boleh mengganti halaman dengan skeleton.
            if (visit.method === 'get' && visit.preserveState !== true && !visit.prefetch) {
                timer = window.setTimeout(() => setNavigating(true), 150);
            }
        });
        const offFinish = router.on('finish', () => {
            window.clearTimeout(timer);
            setNavigating(false);
        });

        return () => {
            window.clearTimeout(timer);
            offStart();
            offFinish();
        };
    }, []);

    // Selama drawer HP terbuka, halaman di belakangnya tidak ikut bergulir. Layar yang melebar ke desktop
    // (mis. tablet diputar) menutup drawer agar gulir tidak tertinggal terkunci.
    useEffect(() => {
        if (!mobileOpen) {
            return;
        }

        const desktop = window.matchMedia('(min-width: 1024px)');
        const closeOnDesktop = () => desktop.matches && setMobileOpen(false);

        document.body.style.overflow = 'hidden';
        desktop.addEventListener('change', closeOnDesktop);

        return () => {
            document.body.style.overflow = '';
            desktop.removeEventListener('change', closeOnDesktop);
        };
    }, [mobileOpen]);

    const toggleCollapsed = () => {
        setCollapsed((current) => {
            try {
                localStorage.setItem(STORAGE_KEY, current ? '0' : '1');
            } catch {
                // preferensi sidebar tidak tersimpan
            }

            return !current;
        });
    };

    const matches = (url: string, match: string) => url === match || url.startsWith(match + '/') || url.startsWith(match + '?');
    const isActive = (item: NavItem) => !(item.exclude ?? []).some((path) => matches(url, path)) && [item.match, ...(item.alsoMatch ?? [])].some((match) => !!match && matches(url, match));

    const sidebar = (compact: boolean) => (
        <div className="flex h-full flex-col">
            <div className={cn('flex h-16 shrink-0 items-center gap-2.5 border-b border-sidebar-border px-4 text-white', compact && 'justify-center px-0')}>
                <BrandLogo size="sm" square={compact} className="shadow-lg shadow-indigo-500/30" />
                {!compact && (
                    <div className="leading-tight">
                        <div className="text-sm font-semibold">{brand.name}</div>
                        <div className="text-[11px] text-white/75 dark:text-slate-400">Manajemen ISP</div>
                    </div>
                )}
            </div>
            <nav className="flex-1 space-y-5 overflow-y-auto overscroll-contain px-3 py-4">
                {navigation.map((group) => {
                    const items = group.items.filter((item) => !item.permission || permissions.includes(item.permission));

                    if (items.length === 0) {
                        return null;
                    }

                    return (
                        <div key={group.title}>
                            {!compact && (
                                <div className="mb-2 px-3 text-xs font-semibold text-white/70 dark:text-slate-400">{group.title}</div>
                            )}
                            {compact && <div className="mx-2 mb-1.5 border-t border-sidebar-border" />}
                            <div className="space-y-0.5">
                                {items.map((item) => (
                                    <NavLink key={item.label} item={item} collapsed={compact} active={isActive(item)} group={group.title} onNavigate={() => setMobileOpen(false)} />
                                ))}
                            </div>
                        </div>
                    );
                })}
            </nav>
        </div>
    );

    return (
        <div className="min-h-screen">
            <aside
                className={cn(
                    'fixed inset-y-0 left-0 z-30 hidden border-r border-sidebar-border bg-sidebar-gradient transition-[width] duration-200 lg:block',
                    collapsed ? 'w-[68px]' : 'w-64',
                )}
            >
                {sidebar(collapsed)}
            </aside>

            {mobileOpen && <div className="fixed inset-0 z-40 animate-fade-in bg-black/40 backdrop-blur-sm lg:hidden" onClick={() => setMobileOpen(false)} />}
            <aside
                className={cn(
                    'fixed inset-y-0 left-0 z-50 w-72 border-r border-sidebar-border bg-sidebar-gradient shadow-xl transition-transform duration-200 lg:hidden',
                    mobileOpen ? 'translate-x-0' : '-translate-x-full',
                )}
            >
                <Button variant="closeIcon" size="icon" className="absolute top-3.5 right-3 text-white hover:bg-white/15 hover:text-white" onClick={() => setMobileOpen(false)} aria-label="Tutup menu">
                    <X className="size-4" />
                </Button>
                {sidebar(false)}
            </aside>

            <div className={cn('flex min-h-screen flex-col transition-[padding] duration-200', collapsed ? 'lg:pl-[68px]' : 'lg:pl-64')}>
                <header className="glass backdrop-blur-[3px] backdrop-saturate-100 bg-navbar-gradient sticky top-0 z-20 flex h-16 items-center gap-3 border-b px-4 shadow-[0_10px_28px_-22px_rgba(79,70,229,0.55)] after:pointer-events-none after:absolute after:inset-x-0 after:bottom-[-1px] after:h-px after:bg-gradient-to-r after:from-transparent after:via-primary/60 after:to-transparent sm:px-6">
                    <Button variant="ghost" size="icon" className="rounded-xl border border-border/70 bg-card/60 shadow-xs hover:bg-card lg:hidden" onClick={() => setMobileOpen(true)} aria-label="Buka menu">
                        <Menu className="size-5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="hidden rounded-xl border border-border/70 bg-card/60 shadow-xs hover:bg-card lg:inline-flex" onClick={toggleCollapsed} aria-label="Ciutkan sidebar">
                        {collapsed ? <PanelLeftOpen className="size-[18px]" /> : <PanelLeftClose className="size-[18px]" />}
                    </Button>
                    <span className="min-w-0 truncate text-base font-bold tracking-tight lg:hidden">{brand.name}</span>
                    <div className="ml-auto shrink-0">
                        <UserMenu name={user?.name ?? ''} role={user?.roles.join(', ') ?? ''} avatarUrl={user?.avatar_url} />
                    </div>
                </header>
                <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6">
                    {navigating ? <PageSkeleton /> : <div className="animate-fade-in">{children}</div>}
                </main>

                <footer className="sticky bottom-0 z-10 bg-background/80 backdrop-blur-md">
                    <p className="px-4 py-3 text-center text-xs text-muted-foreground">
                        © {new Date().getFullYear()} <span className="font-semibold text-foreground">{brand.name}</span> · Manajemen ISP
                    </p>
                </footer>
            </div>
            <Toaster />
        </div>
    );
}
