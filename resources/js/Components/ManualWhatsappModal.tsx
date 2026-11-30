import { useForm } from '@inertiajs/react';
import { useEffect, useState } from 'react';

import { Button } from '@/Components/ui/Button';
import { Field, Select, Textarea } from '@/Components/ui/Field';
import { Modal } from '@/Components/ui/Modal';
import { formatDate, formatRupiah } from '@/lib/utils';

type Options = {
    phone: string | null;
    configured: boolean;
    status: string;
    invoices: { id: number; invoice_number: string; remaining: number; due_date: string }[];
};

type Props = { customer: { id: number; name: string } | null; invoiceId?: number | null; onClose: () => void };

const KINDS: { value: string; label: string; hint: string }[] = [
    { value: 'invoice', label: 'Tagihan', hint: 'Pesan tagihan lengkap: periode, total, rincian, dan tautan bayar.' },
    { value: 'reminder', label: 'Pengingat tagihan', hint: 'Ringkas: nomor invoice, sisa tagihan, jatuh tempo, dan tautan bayar.' },
    { value: 'isolated', label: 'Pemberitahuan isolir', hint: 'Layanan diisolir karena tagihan lewat jatuh tempo, dengan tautan bayar.' },
    { value: 'reopened', label: 'Layanan aktif kembali', hint: 'Layanan sudah dibuka kembali; minta pelanggan menyalakan ulang modem.' },
    { value: 'custom', label: 'Pesan bebas', hint: 'Tulis sendiri isi pesannya.' },
];

/** Dialog kirim WhatsApp manual ke satu pelanggan: langsung terkirim tanpa jeda acak, tidak terpengaruh saklar notifikasi otomatis. */
export function ManualWhatsappModal({ customer, invoiceId = null, onClose }: Props) {
    const [options, setOptions] = useState<Options | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const form = useForm({ kind: 'invoice', invoice_id: '', text: '' });

    useEffect(() => {
        setOptions(null);
        setLoadError(null);
        form.reset();
        form.clearErrors();

        if (!customer) {
            return;
        }

        const controller = new AbortController();

        fetch(`/customers/${customer.id}/whatsapp`, { headers: { Accept: 'application/json' }, signal: controller.signal })
            .then(async (response) => {
                if (!response.ok) {
                    throw new Error('Gagal memuat data pelanggan.');
                }

                const data: Options = await response.json();
                setOptions(data);
                const preselected = data.invoices.find((invoice) => invoice.id === invoiceId) ?? data.invoices[0];
                form.setData({
                    kind: data.invoices.length === 0 ? (data.status === 'isolated' ? 'isolated' : 'custom') : 'invoice',
                    invoice_id: preselected ? String(preselected.id) : '',
                    text: '',
                });
            })
            .catch((exception: Error) => exception.name !== 'AbortError' && setLoadError(exception.message));

        return () => controller.abort();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [customer?.id, invoiceId]);

    const needsInvoice = form.data.kind === 'invoice' || form.data.kind === 'reminder';
    const selected = KINDS.find((item) => item.value === form.data.kind);
    const blocked = options !== null && (!options.configured || !options.phone || (needsInvoice && options.invoices.length === 0));

    const submit = (event: React.FormEvent) => {
        event.preventDefault();

        if (customer) {
            form.post(`/customers/${customer.id}/whatsapp`, { preserveScroll: true, onSuccess: onClose });
        }
    };

    return (
        <Modal
            open={customer !== null}
            title={`Kirim WhatsApp${customer ? ` · ${customer.name}` : ''}`}
            description="Terkirim langsung, tanpa jeda acak dan tanpa mengikuti saklar notifikasi otomatis."
            onClose={onClose}
            footer={
                <>
                    <Button variant="close" onClick={onClose}>
                        Batal
                    </Button>
                    <Button type="submit" form="manual-whatsapp-form" disabled={form.processing || options === null || blocked}>
                        {form.processing ? 'Mengirim...' : 'Kirim sekarang'}
                    </Button>
                </>
            }
        >
            {loadError && <p className="text-sm text-destructive">{loadError}</p>}
            {!options && !loadError && <p className="text-sm text-muted-foreground">Memuat...</p>}
            {options && (
                <form id="manual-whatsapp-form" onSubmit={submit} className="animate-fade-in space-y-4">
                    {!options.configured && <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">WhatsApp belum aktif atau belum dikonfigurasi di Pengaturan, jadi pesan tidak bisa dikirim.</div>}
                    {!options.phone && <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">Pelanggan ini belum punya nomor WhatsApp.</div>}
                    {options.phone && (
                        <div className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">
                            Tujuan: <span className="num font-medium">{options.phone}</span>
                        </div>
                    )}

                    <Field label="Jenis pesan" error={form.errors.kind} hint={selected?.hint}>
                        <Select value={form.data.kind} onChange={(event) => form.setData('kind', event.target.value)}>
                            {KINDS.map((item) => (
                                <option key={item.value} value={item.value}>
                                    {item.label}
                                </option>
                            ))}
                        </Select>
                    </Field>

                    {needsInvoice &&
                        (options.invoices.length === 0 ? (
                            <p className="animate-fade-in text-sm text-muted-foreground">Pelanggan ini tidak punya invoice yang belum lunas.</p>
                        ) : (
                            <Field label="Invoice" error={form.errors.invoice_id} className="animate-fade-in">
                                <Select value={form.data.invoice_id} onChange={(event) => form.setData('invoice_id', event.target.value)}>
                                    {options.invoices.map((invoice) => (
                                        <option key={invoice.id} value={invoice.id}>
                                            {invoice.invoice_number} · sisa {formatRupiah(invoice.remaining)} · jatuh tempo {formatDate(invoice.due_date)}
                                        </option>
                                    ))}
                                </Select>
                            </Field>
                        ))}

                    {form.data.kind === 'custom' && (
                        <Field label="Isi pesan" error={form.errors.text} hint={`${form.data.text.length}/1000 karakter`} className="animate-fade-in">
                            <Textarea rows={5} maxLength={1000} value={form.data.text} onChange={(event) => form.setData('text', event.target.value)} placeholder="Tulis pesan untuk pelanggan..." required />
                        </Field>
                    )}
                </form>
            )}
        </Modal>
    );
}
