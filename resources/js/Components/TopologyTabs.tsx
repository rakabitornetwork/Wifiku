import { Link, usePage } from '@inertiajs/react';

import { cn } from '@/lib/utils';

const tabs = [
    { label: 'Peta', href: '/topology' },
    { label: 'Jaringan 3D', href: '/topology/jaringan' },
];

export function TopologyTabs() {
    const path = usePage().url.split('?')[0];

    return (
        <div className="mb-5 flex gap-1 border-b">
            {tabs.map((tab) => (
                <Link
                    key={tab.href}
                    href={tab.href}
                    aria-current={path === tab.href ? 'page' : undefined}
                    className={cn(
                        '-mb-px border-b-2 px-4 py-2 text-sm font-medium transition',
                        path === tab.href ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
                    )}
                >
                    {tab.label}
                </Link>
            ))}
        </div>
    );
}
