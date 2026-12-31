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
            <div className={cn('group relative flex flex-wrap items-center justify-between gap-2 overflow-hidden rounded-t-2xl px-3 py-2 sm:flex-nowrap sm:px-6', statTones[tone].card)}>
                <span className="pointer-events-none absolute -right-3 -bottom-6 text-white/10 transition duration-500 group-hover:scale-110 group-hover:text-white/15 [&>svg]:rotate-12">{sized('size-24')}</span>
                <div className="relative flex min-w-0 flex-1 basis-full items-center gap-3 sm:basis-auto">
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/20 ring-1 ring-white/30 backdrop-blur-sm">{sized('size-3.5')}</span>
                    <div className="min-w-0">
                        <h2 className="text-xs font-medium tracking-tight sm:text-lg">{title}</h2>
                        {description && <p className="text-[11px] leading-tight text-white/80">{description}</p>}
                    </div>
                </div>
                {action && <div className="relative shrink-0">{action}</div>}
            </div>
        );
    }

    return (
        <div className="flex items-start justify-between gap-3 border-b px-4 py-2.5 sm:gap-4 sm:px-6">
            <div className="min-w-0">
                <h2 className="text-xs font-medium tracking-tight sm:text-lg">{title}</h2>
                {description && <p className="text-[11px] leading-tight text-muted-foreground">{description}</p>}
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

/** Perkiraan lebar teks tebal dalam em, agar angka kartu mengecil seperlunya dan selalu satu baris. */
const textWidthEm = (text: string): number => Math.max(1, [...text].reduce((width, char) => width + (/[.,\s]/.test(char) ? 0.3 : 0.66), 0));

export function StatCard({ label, value, hint, icon, tone = 'default', className }: { label: string; value: string; hint?: string; icon: ReactNode; tone?: StatTone; className?: string }) {
    const sized = (iconClass: string) => (isValidElement(icon) ? cloneElement(icon as ReactElement<{ className?: string }>, { className: iconClass }) : icon);

    return (
        <Card className={cn('group relative flex min-w-0 items-center gap-2.5 overflow-hidden p-3 transition duration-300 hover:-translate-y-1 hover:shadow-xl xl:gap-4 xl:p-5', statTones[tone].card, className)}>
            <span className="pointer-events-none absolute -right-4 -bottom-5 text-white/10 transition duration-500 group-hover:scale-110 group-hover:text-white/15 [&>svg]:rotate-12">{sized('size-28')}</span>
            <span className="relative grid size-9 shrink-0 place-items-center rounded-xl xl:size-12 bg-white/20 ring-1 ring-white/30 backdrop-blur-sm">{sized('size-4 xl:size-6')}</span>
            <span className="@container relative min-w-0 flex-1">
                <span
                    className="num block leading-none font-bold whitespace-nowrap [--stat-size:1rem] min-[420px]:[--stat-size:1.125rem] sm:[--stat-size:1.875rem]"
                    style={{ fontSize: `min(var(--stat-size), calc(100cqi / ${textWidthEm(value)}))` }}
                >
                    {value}
                </span>
                <span className="mt-1 block text-xs font-medium text-white/90 sm:text-sm">{label}</span>
                {hint && <span className="mt-0.5 block text-xs text-white/75">{hint}</span>}
            </span>
        </Card>
    );
}
