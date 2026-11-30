import { Link, router, usePage } from '@inertiajs/react';
import { Banknote, LogOut, Moon, ReceiptText, Sun, UserRound, Users } from 'lucide-react';
import { type ReactNode } from 'react';

import { BrandLogo, useBrand } from '@/Components/BrandLogo';
import { Toaster } from '@/Components/Toaster';
import { Button } from '@/Components/ui/Button';
import { useTheme } from '@/Hooks/useTheme';
import { cn } from '@/lib/utils';

const tabs = [
    { label: 'Pelanggan', href: '/mitra', icon: Users, match: (url: string) => url === '/mitra' || url.startsWith('/mitra?') },
    { label: 'Rekap', href: '/mitra/rekap', icon: Banknote, match: (url: string) => url.startsWith('/mitra/rekap') },
    { label: 'Tagihan Akses', href: '/mitra/tagihan-akses', icon: ReceiptText, match: (url: string) => url.startsWith('/mitra/tagihan-akses') },
    { label: 'Akun', href: '/mitra/akun', icon: UserRound, match: (url: string) => url.startsWith('/mitra/akun') },
];

/** Kerangka area mitra penagih: header berisi nama perusahaan, nama mitra, ganti tema dan keluar; tab navigasi di bawahnya. */
export function MitraShell({ children }: { children: ReactNode }) {
    const { theme, toggleTheme } = useTheme();
    const brand = useBrand();
    const { url, props } = usePage<{ auth: { user: { name: string } } | null }>();

    return (
        <div className="flex min-h-screen flex-col bg-slate-100 dark:bg-background">
            <div className="bg-[#0b1026] text-white">
                <header className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-3 px-4">
                    <div className="flex min-w-0 items-center gap-3">
                        <BrandLogo size="sm" />
                        <div className="min-w-0 leading-tight">
                            <div className="truncate text-sm font-semibold">{brand.name}</div>
                            <div className="truncate text-xs text-indigo-200/70">Mitra · {props.auth?.user.name}</div>
                        </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <Button variant="ghost" size="icon" className="text-white/80 hover:bg-white/10 hover:text-white" onClick={toggleTheme} aria-label="Ganti tema">
                            {theme === 'dark' ? <Sun className="size-[18px]" /> : <Moon className="size-[18px]" />}
                        </Button>
                        <Button variant="danger" size="sm" onClick={() => router.post('/logout')} aria-label="Keluar">
                            <LogOut className="size-3.5" /> Keluar
                        </Button>
                    </div>
                </header>
                <nav className="mx-auto grid max-w-3xl grid-cols-4 gap-1 px-2 pb-2" aria-label="Menu mitra">
                    {tabs.map((tab) => (
                        <Link
                            key={tab.href}
                            href={tab.href}
                            className={cn('flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-medium transition sm:text-sm', tab.match(url) ? 'bg-white/15 text-white' : 'text-indigo-100/70 hover:text-white')}
                        >
                            <tab.icon className="size-4 shrink-0" />
                            <span className="truncate">{tab.label}</span>
                        </Link>
                    ))}
                </nav>
            </div>
            <main className="mx-auto w-full max-w-3xl flex-1 space-y-4 px-4 py-5">{children}</main>
            <Toaster />
        </div>
    );
}
