import { useForm } from '@inertiajs/react';
import { useEffect, useState } from 'react';

import { Button } from '@/Components/ui/Button';
import { Field, Select } from '@/Components/ui/Field';
import { Modal } from '@/Components/ui/Modal';
import { formatRupiah } from '@/lib/utils';

type Options = {
    name: string | null;
    phone: string | null;
    configured: boolean;
    payments: { id: number; merchant_ref: string; method: string; channel: string | null; amount: number; paid_at: string | null }[];
};

type Props = { invoice: { id: number; invoice_number: string } | null; onClose: () => void };

const METHOD_LABEL: Record<string, string> = { cash: 'Tunai', transfer: 'Transfer', gateway: 'Online' };

const formatDateTime = (value: string | null): string =>
    value ? new Date(value).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';

/** Dialog kirim ulang bukti bayar ke WhatsApp pelanggan: langsung terkirim tanpa jeda acak, tidak terpengaruh saklar notifikasi otomatis. */
export function PaymentReceiptWhatsappModal({ invoice, onClose }: Props) {
    const [options, setOptions] = useState<Options | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const form = useForm({ payment_id: '' });

    useEffect(() => {
        setOptions(null);
        setLoadError(null);
        form.reset();
        form.clearErrors();

        if (!invoice) {
            return;
        }

        const controller = new AbortController();

        fetch(`/invoices/${invoice.id}/receipt-whatsapp`, { headers: { Accept: 'application/json' }, signal: controller.signal })
            .then(async (response) => {
                if (!response.ok) {
                    throw new Error('Gagal memuat data pembayaran.');
                }

                const data: Options = await response.json();
                setOptions(data);
                form.setData('payment_id', data.payments[0] ? String(data.payments[0].id) : '');
            })
            .catch((exception: Error) => exception.name !== 'AbortError' && setLoadError(exception.message));

        return () => controller.abort();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [invoice?.id]);

    const blocked = options !== null && (!options.configured || !options.phone || options.payments.length === 0);

    const submit = (event: React.FormEvent) => {
        event.preventDefault();

        if (invoice) {
            form.post(`/invoices/${invoice.id}/receipt-whatsapp`, { preserveScroll: true, onSuccess: onClose });
        }
    };

    return (
        <Modal
            open={invoice !== null}
            title={`Kirim Bukti Bayar${invoice ? ` · ${invoice.invoice_number}` : ''}`}
            description="Terkirim langsung ke WhatsApp pelanggan, tanpa jeda acak dan tanpa mengikuti saklar notifikasi otomatis."
            onClose={onClose}
            footer={
                <>
                    <Button variant="close" onClick={onClose}>
                        Batal
                    </Button>
                    <Button type="submit" form="payment-receipt-form" disabled={form.processing || options === null || blocked}>
                        {form.processing ? 'Mengirim...' : 'Kirim sekarang'}
                    </Button>
                </>
            }
        >
            {loadError && <p className="text-sm text-destructive">{loadError}</p>}
            {!options && !loadError && <p className="text-sm text-muted-foreground">Memuat...</p>}
            {options && (
                <form id="payment-receipt-form" onSubmit={submit} className="animate-fade-in space-y-4">
                    {!options.configured && <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">WhatsApp belum aktif atau belum dikonfigurasi di Pengaturan, jadi pesan tidak bisa dikirim.</div>}
                    {!options.phone && <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm">Pelanggan ini belum punya nomor WhatsApp.</div>}
                    {options.phone && (
                        <div className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">
                            Tujuan: {options.name && <span className="font-medium">{options.name} · </span>}
                            <span className="num font-medium">{options.phone}</span>
                        </div>
                    )}
                    {options.payments.length === 0 ? (
                        <p className="text-sm text-muted-foreground">Invoice ini belum punya pembayaran yang berstatus lunas.</p>
                    ) : (
                        <Field label="Pembayaran" error={form.errors.payment_id} hint="Pesan berisi nominal, waktu, nomor referensi, dan status tagihan (lunas atau sisa).">
                            <Select value={form.data.payment_id} onChange={(event) => form.setData('payment_id', event.target.value)}>
                                {options.payments.map((payment) => (
                                    <option key={payment.id} value={payment.id}>
                                        {formatDateTime(payment.paid_at)} · {METHOD_LABEL[payment.method] ?? payment.method}
                                        {payment.channel ? ` (${payment.channel})` : ''} · {formatRupiah(payment.amount)}
                                    </option>
                                ))}
                            </Select>
                        </Field>
                    )}
                </form>
            )}
        </Modal>
    );
}
