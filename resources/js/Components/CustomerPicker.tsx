import { useEffect, useState } from 'react';

import { Input } from '@/Components/ui/Field';

export type CustomerOption = { id: number; customer_code: string; name: string; router_id?: number; odp_id?: number | null };

type Props = {
    value: CustomerOption | null;
    onChange: (customer: CustomerOption | null) => void;
    /** Batasi hasil ke satu status pelanggan, mis. 'active'. */
    status?: string;
};

/** Pencarian pelanggan asinkron (kode atau nama) agar daftar pelanggan besar tidak dimuat sekaligus. */
export function CustomerPicker({ value, onChange, status }: Props) {
    const [term, setTerm] = useState('');
    const [results, setResults] = useState<CustomerOption[]>([]);
    const [notice, setNotice] = useState<string | null>(null);

    useEffect(() => {
        if (term.trim().length < 2) {
            setResults([]);
            setNotice(null);

            return;
        }

        const controller = new AbortController();
        const timer = window.setTimeout(async () => {
            try {
                const response = await fetch(`/customers/search?q=${encodeURIComponent(term)}${status ? `&status=${status}` : ''}`, {
                    headers: { Accept: 'application/json' },
                    signal: controller.signal,
                });
                const found: CustomerOption[] = response.ok ? await response.json() : [];
                setResults(found);
                setNotice(!response.ok ? 'Pencarian gagal dimuat. Muat ulang halaman lalu coba lagi.' : found.length === 0 ? 'Tidak ada pelanggan yang cocok.' : null);
            } catch (error) {
                if ((error as Error).name !== 'AbortError') {
                    setResults([]);
                    setNotice('Pencarian gagal dimuat. Muat ulang halaman lalu coba lagi.');
                }
            }
        }, 250);

        return () => {
            window.clearTimeout(timer);
            controller.abort();
        };
    }, [term, status]);

    if (value) {
        return (
            <div className="flex h-9 items-center justify-between rounded-lg border border-input bg-card px-3 text-sm">
                <span>
                    <span className="num text-muted-foreground">{value.customer_code}</span> · {value.name}
                </span>
                <button type="button" onClick={() => onChange(null)} className="text-xs text-primary hover:underline">
                    Ganti
                </button>
            </div>
        );
    }

    return (
        <div>
            <Input value={term} onChange={(event) => setTerm(event.target.value)} placeholder="Ketik kode atau nama pelanggan..." />
            {results.length > 0 && (
                <ul className="mt-1 max-h-56 w-full overflow-y-auto rounded-lg border bg-card p-1 shadow-lg">
                    {results.map((customer) => (
                        <li key={customer.id}>
                            <button
                                type="button"
                                onClick={() => {
                                    onChange(customer);
                                    setTerm('');
                                    setResults([]);
                                }}
                                className="flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm hover:bg-muted"
                            >
                                <span className="num text-xs text-muted-foreground">{customer.customer_code}</span>
                                {customer.name}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
            {notice && <p className="mt-1 text-xs text-muted-foreground">{notice}</p>}
        </div>
    );
}
