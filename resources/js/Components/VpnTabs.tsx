import { Link, usePage } from '@inertiajs/react';
import { Server, Users } from 'lucide-react';
import { type ReactNode } from 'react';

import { cn } from '@/lib/utils';

const tabs = [
    { label: 'Akun & Server VPN', href: '/vpn', icon: Server, matches: (url: string) => !url.startsWith('/vpn/members') },
    { label: 'Member', href: '/vpn/members', icon: Users, matches: (url: string) => url.startsWith('/vpn/members') },
];

/** Navigasi antar halaman modul VPN Tunnel; `action` ditaruh rata kanan pada baris tab yang sama. */
export function VpnTabs({ action }: { action?: ReactNode }) {
    const { url } = usePage();

    return (
        <div className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b">
            <nav className="flex gap-1" aria-label="Menu VPN Tunnel">
                {tabs.map((tab) => {
                    const active = tab.matches(url);

                    return (
                        <Link
                            key={tab.href}
                            href={tab.href}
                            aria-current={active ? 'page' : undefined}
                            className={cn(
                                '-mb-px inline-flex items-center gap-2 border-b-2 px-4 py-2.5 text-sm font-medium transition',
                                active ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
                            )}
                        >
                            <tab.icon className="size-4" />
                            {tab.label}
                        </Link>
                    );
                })}
            </nav>
            {action && <div className="pb-2">{action}</div>}
        </div>
    );
}
