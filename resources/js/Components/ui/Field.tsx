import { CalendarDays, Clock } from 'lucide-react';
import { type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes, forwardRef } from 'react';

import { cn } from '@/lib/utils';

const controlClass =
    'w-full rounded-lg border border-input bg-card px-3 text-sm text-foreground shadow-xs transition placeholder:text-muted-foreground/60 hover:border-primary/40 focus:border-ring focus:ring-[3px] focus:ring-ring/20 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60';

const pickerTypes = new Set(['date', 'month', 'week', 'datetime-local', 'time']);

/**
 * Field tanggal/waktu diberi ikon kalender yang selalu terlihat (ikon bawaan browser hampir tak tampak di tema gelap,
 * dan tiap browser berbeda). Ikon bawaan dibuat transparan tapi tetap menerima klik; klik di mana pun pada field
 * membuka pemilih tanggal. Kelas lebar dari pemanggil (mis. w-44) dipasang di pembungkus.
 */
export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function Input({ className, type, onClick, ...props }, ref) {
    if (type === undefined || !pickerTypes.has(type)) {
        return <input ref={ref} type={type} className={cn(controlClass, 'h-10', className)} onClick={onClick} {...props} />;
    }

    const Icon = type === 'time' ? Clock : CalendarDays;

    return (
        <div className={cn('relative w-full', className)}>
            <input
                ref={ref}
                type={type}
                className={cn(
                    controlClass,
                    'h-10 pr-10 [&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:right-0 [&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:w-10 [&::-webkit-calendar-picker-indicator]:cursor-pointer [&::-webkit-calendar-picker-indicator]:opacity-0',
                )}
                onClick={(event) => {
                    onClick?.(event);

                    try {
                        event.currentTarget.showPicker?.();
                    } catch {
                        // Browser menolak membuka pemilih (mis. field dinonaktifkan); abaikan.
                    }
                }}
                {...props}
            />
            <Icon aria-hidden className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted-foreground" />
        </div>
    );
});

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
    { className, ...props },
    ref,
) {
    return <textarea ref={ref} rows={3} className={cn(controlClass, 'py-2', className)} {...props} />;
});

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(function Select({ className, children, ...props }, ref) {
    return (
        <select ref={ref} className={cn(controlClass, 'h-10 pr-8', className)} {...props}>
            {children}
        </select>
    );
});

type FieldProps = {
    label: string;
    error?: string;
    hint?: string;
    className?: string;
    children: ReactNode;
};

export function Field({ label, error, hint, className, children }: FieldProps) {
    return (
        <label className={cn('flex flex-col gap-1.5', className)}>
            <span className="text-xs font-semibold text-foreground/85">{label}</span>
            {children}
            {hint && !error && <span className="text-xs text-muted-foreground">{hint}</span>}
            {error && <span className="text-xs text-destructive">{error}</span>}
        </label>
    );
}

export function Checkbox({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
    return (
        <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input
                type="checkbox"
                checked={checked}
                onChange={(event) => onChange(event.target.checked)}
                className="size-4 rounded border-input accent-[var(--primary)]"
            />
            {label}
        </label>
    );
}
