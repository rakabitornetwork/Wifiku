import { useForm } from '@inertiajs/react';
import { useEffect, useState } from 'react';

import { Button } from '@/Components/ui/Button';
import { Field, Input } from '@/Components/ui/Field';
import { Modal } from '@/Components/ui/Modal';
import { formatDate, formatRupiah } from '@/lib/utils';

type Defaults = {
    status: string;
    package: string | null;
    period_start: string;
    period_end: string;
    due_date: string;
    amount: number;
    monthly_price: number;
    prorata_days: number | null;
    period_days: number | null;
    existing: string | null;
    under_promise: boolean;
    is_isolation_bypassed: boolean;
};

type Props = { customer: { id: number; name: string } | null; onClose: () => void };

function dateFromToday(days: number): string {
    const date = new Date();
    date.setDate(date.getDate() + days);

    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
}

/** Dialog tagihan manual: periode, jatuh tempo, dan jumlah dipilih admin. Jatuh tempo yang sudah lewat langsung mengisolir pelanggan. */
export function ManualInvoiceModal({ customer, onClose }: Props) {
    const [defaults, setDefaults] = useState<Defaults | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const form = useForm({ period_start: '', period_end: '', due_date: '', amount: '' });

    useEffect(() => {
        setDefaults(null);
        setLoadError(null);
        form.reset();
        form.clearErrors();

        if (!customer) {
            return;
        }

        const controller = new AbortController();

        fetch(`/customers/${customer.id}/manual-invoice`, { headers: { Accept: 'application/json' }, signal: controller.signal })
            .then(async (response) => {
                if (!response.ok) {
                    throw new Error('Gagal memuat data tagihan.');
                }

                const data: Defaults = await response.json();
                setDefaults(data);
                form.setData({ period_start: data.period_start, period_end: data.period_end, due_date: data.due_date, amount: String(data.amount) });
            })
            .catch((exception: Error) => exception.name !== 'AbortError' && setLoadError(exception.message));

        return () => controller.abort();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [customer?.id]);

    const today = dateFromToday(0);
    const overdue = form.data.due_date !== '' && form.data.due_date < today;

    const submit = (event: React.FormEvent) => {
        event.preventDefault();

        if (customer) {
            form.post(`/customers/${customer.id}/manual-invoice`, { preserveScroll: true, onSuccess: onClose });
        }
    };

    return (
        <Modal
            open={customer !== null}
            title={`Buat tagihan${customer ? ` · ${customer.name}` : ''}`}
            description="Terbitkan tagihan dengan periode dan jatuh tempo pilihan Anda."
            onClose={onClose}
            footer={
                <>
                    <Button variant="close" onClick={onClose}>
                        Batal
                    </Button>
                    <Button type="submit" form="manual-invoice-form" variant={overdue ? 'danger' : 'primary'} disabled={form.processing || defaults === null || defaults.existing !== null}>
                        {form.processing ? 'Memproses...' : overdue ? 'Buat tagihan dan isolir' : 'Buat tagihan'}
                    </Button>
                </>
            }
        >
            {loadError && <p className="text-sm text-destructive">{loadError}</p>}
            {!defaults && !loadError && <p className="text-sm text-muted-foreground">Memuat...</p>}
            {defaults && (
                <form id="manual-invoice-form" onSubmit={submit} className="animate-fade-in space-y-4">
                    {defaults.existing && (
                        <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">
                            Periode yang berakhir {formatDate(defaults.period_end)} sudah punya tagihan <span className="num font-medium">{defaults.existing}</span>. Ubah periode di bawah, atau batalkan tagihan itu dulu.
                        </div>
                    )}

                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field label="Periode mulai" error={form.errors.period_start}>
                            <Input type="date" value={form.data.period_start} onChange={(event) => form.setData('period_start', event.target.value)} required />
                        </Field>
                        <Field label="Periode selesai" error={form.errors.period_end}>
                            <Input type="date" value={form.data.period_end} onChange={(event) => form.setData('period_end', event.target.value)} required />
                        </Field>
                    </div>

                    <Field label="Jatuh tempo" error={form.errors.due_date} hint="Bisa tanggal yang sudah lewat.">
                        <Input type="date" value={form.data.due_date} onChange={(event) => form.setData('due_date', event.target.value)} required />
                    </Field>
                    <div className="flex flex-wrap gap-2">
                        <Button type="button" size="sm" variant="outline" onClick={() => form.setData('due_date', dateFromToday(-1))}>
                            Kemarin
                        </Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => form.setData('due_date', dateFromToday(0))}>
                            Hari ini
                        </Button>
                        <Button type="button" size="sm" variant="outline" onClick={() => form.setData('due_date', defaults.due_date)}>
                            Bawaan
                        </Button>
                    </div>

                    <Field label={`Jumlah (Rp)${defaults.package ? ` · paket ${defaults.package}` : ''}`} error={form.errors.amount} hint={defaults.prorata_days !== null ? `Bawaan: ${formatRupiah(defaults.amount)} (prorata ${defaults.prorata_days}/${defaults.period_days} hari dari ${formatRupiah(defaults.monthly_price)}).` : `Bawaan: ${formatRupiah(defaults.amount)} (harga paket).`}>
                        <Input type="number" min={1} value={form.data.amount} onChange={(event) => form.setData('amount', event.target.value)} />
                    </Field>

                    {!overdue && <p className="text-xs text-muted-foreground">Tagihan dibuat tanpa mengirim WhatsApp ke pelanggan. Bila perlu, kirim dari menu Tagihan & Invoice.</p>}

                    {overdue && (
                        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
                            {defaults.under_promise
                                ? 'Pelanggan sedang dalam masa Janji Bayar, jadi tidak diisolir sampai masa itu berakhir.'
                                : defaults.is_isolation_bypassed && defaults.status !== 'isolated'
                                  ? 'Pelanggan ini memakai bypass isolir, jadi tidak diisolir walaupun jatuh tempo sudah lewat.'
                                  : defaults.status === 'isolated'
                                    ? 'Jatuh tempo sudah lewat. Pelanggan sudah berstatus isolir, jadi hanya tagihannya yang dicatat.'
                                    : 'Jatuh tempo sudah lewat: pelanggan akan langsung diisolir di router, dan pesan isolir dikirim lewat WhatsApp.'}
                        </div>
                    )}
                </form>
            )}
        </Modal>
    );
}
