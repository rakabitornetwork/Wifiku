import { cn } from '@/lib/utils';

/** Satu pilihan berbentuk kartu kecil: judul tebal dan keterangan di bawahnya. */
export function ChoiceRadio({ group, title, detail, checked, onSelect }: { group: string; title: string | null; detail: string; checked: boolean; onSelect: () => void }) {
    return (
        <label
            className={cn(
                'relative min-w-24 cursor-pointer rounded-xl border bg-card px-4 py-2 transition hover:border-primary/50 has-focus-visible:ring-2 has-focus-visible:ring-ring has-focus-visible:ring-offset-2',
                checked && 'border-primary bg-primary/10 ring-1 ring-primary',
            )}
        >
            <input type="radio" name={group} className="absolute inset-0 cursor-pointer opacity-0" checked={checked} onChange={onSelect} />
            <span className="num block font-semibold">{title}</span>
            <span className="block max-w-40 truncate text-xs text-muted-foreground">{detail}</span>
        </label>
    );
}
