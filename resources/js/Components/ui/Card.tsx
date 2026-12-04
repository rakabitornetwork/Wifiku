import { cloneElement, isValidElement, type HTMLAttributes, type ReactElement, type ReactNode } from 'react';

import { cn } from '@/lib/utils';

/** Permukaan kartu bersama; dipakai juga oleh elemen bergaya kartu di luar komponen Card (mis. langkah proses di landing). */
export const cardSurface = 'rounded-2xl border bg-card text-card-foreground shadow-[0_1px_2px_rgba(15,23,42,0.05),0_14px_30px_-18px_rgba(15,23,42,0.22)] dark:shadow-[0_1px_0_rgba(255,255,255,0.03)_inset]';

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
    return (
        <div
            className={cn('min-w-0', cardSurface, className)}
            {...props}
        />
    );
}

export function CardHeader({ title, description, action, tone, icon }: { title: string; description?: string; action?: ReactNode; tone?: StatTone; icon?: ReactNode }) {
    if (tone && icon) {
        const sized = (iconClass: string) => (isValidElement(icon) ? cloneElement(icon as ReactElement<{ className?: string }>, { className: iconClass }) : icon);

        return (
            <div className={cn('group relative flex items-center justify-between gap-3 overflow-hidden rounded-t-2xl px-4 py-4 sm:gap-4 sm:px-6', statTones[tone].card)}>
                <span className="pointer-events-none absolute -right-3 -bottom-6 text-white/10 transition duration-500 group-hover:scale-110 group-hover:text-white/15 [&>svg]:rotate-12">{sized('size-24')}</span>
                <div className="relative flex min-w-0 items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-white/20 ring-1 ring-white/30 backdrop-blur-sm">{sized('size-5')}</span>
                    <div className="min-w-0">
                        <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
                        {description && <p className="mt-0.5 text-xs text-white/80">{description}</p>}
                    </div>
                </div>
                {action && <div className="relative shrink-0">{action}</div>}
            </div>
        );
    }

    return (
        <div className="flex items-start justify-between gap-3 border-b px-4 py-4 sm:gap-4 sm:px-6">
            <div className="min-w-0">
                <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
                {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
            </div>
            {action}
        </div>
    );
}

export type StatTone = 'default' | 'green' | 'red' | 'blue' | 'amber' | 'violet' | 'slate' | 'cyan';

/**
 * Kartu angka ringkas dengan isian gradasi yang menyampaikan makna: hijau = baik/pemasukan, merah = masalah/pengeluaran,
 * kuning = perlu perhatian, biru = netral/informasi, ungu = harga/nilai, aqua = konektivitas perangkat, abu = belum diketahui.
 */
const solid = 'border-transparent text-white';

const statTones: Record<StatTone, { card: string; icon: string }> = {
    default: { card: `${solid} bg-gradient-to-br from-indigo-500 to-violet-700 shadow-lg shadow-indigo-600/25`, icon: 'bg-white/20 text-white' },
    green: { card: `${solid} bg-gradient-to-br from-emerald-500 to-teal-700 shadow-lg shadow-emerald-600/25`, icon: 'bg-white/20 text-white' },
    red: { card: `${solid} bg-gradient-to-br from-rose-500 to-red-700 shadow-lg shadow-rose-600/25`, icon: 'bg-white/20 text-white' },
    blue: { card: `${solid} bg-gradient-to-br from-sky-500 to-indigo-700 shadow-lg shadow-sky-600/25`, icon: 'bg-white/20 text-white' },
    amber: { card: `${solid} bg-gradient-to-br from-amber-500 to-orange-700 shadow-lg shadow-amber-600/25`, icon: 'bg-white/20 text-white' },
    cyan: { card: `${solid} bg-gradient-to-br from-cyan-500 to-cyan-800 shadow-lg shadow-cyan-600/25`, icon: 'bg-white/20 text-white' },
    violet: { card: `${solid} bg-gradient-to-br from-violet-500 to-fuchsia-700 shadow-lg shadow-violet-600/25`, icon: 'bg-white/20 text-white' },
    slate: { card: `${solid} bg-gradient-to-br from-slate-500 to-slate-700 shadow-lg shadow-slate-600/20`, icon: 'bg-white/20 text-white' },
};

export function StatCard({ label, value, hint, icon, tone = 'default', className, featured = false }: { label: string; value: string; hint?: string; icon: ReactNode; tone?: StatTone; className?: string; featured?: boolean }) {
    const styles = statTones[tone];

    if (featured) {
        const sized = (iconClass: string) => (isValidElement(icon) ? cloneElement(icon as ReactElement<{ className?: string }>, { className: iconClass }) : icon);

        return (
            <Card className={cn('group relative flex min-w-0 items-center gap-4 overflow-hidden p-4 transition duration-300 hover:-translate-y-1 hover:shadow-xl sm:p-5', styles.card, className)}>
                <span className="pointer-events-none absolute -right-4 -bottom-5 text-white/10 transition duration-500 group-hover:scale-110 group-hover:text-white/15 [&>svg]:rotate-12">{sized('size-28')}</span>
                <span className="relative grid size-12 shrink-0 place-items-center rounded-xl bg-white/20 ring-1 ring-white/30 backdrop-blur-sm">{sized('size-6')}</span>
                <span className="relative min-w-0">
                    <span className="num block text-2xl leading-none font-bold break-words sm:text-3xl">{value}</span>
                    <span className="mt-1 block text-sm font-medium text-white/90">{label}</span>
                    {hint && <span className="mt-0.5 block text-xs text-white/75">{hint}</span>}
                </span>
            </Card>
        );
    }

    return (
        <Card className={cn('relative flex min-w-0 flex-col justify-center overflow-hidden p-4 sm:p-5', styles.card, className)}>
            <span className="pointer-events-none absolute -top-10 -right-8 size-32 rounded-full bg-white/10" />
            <div className="relative flex items-center justify-between gap-3">
                <span className="text-sm font-medium text-white/85">{label}</span>
                <span className={cn('flex size-9 items-center justify-center rounded-xl ring-1 ring-white/20', styles.icon)}>{icon}</span>
            </div>
            <div className="num relative mt-3 text-2xl font-semibold tracking-tight break-words sm:text-3xl">{value}</div>
            {hint && <div className="relative mt-1 text-xs text-white/80">{hint}</div>}
        </Card>
    );
}
