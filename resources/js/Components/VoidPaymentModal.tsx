import { useForm } from '@inertiajs/react';
import { useEffect, useState } from 'react';

import { Button } from '@/Components/ui/Button';
import { Field, Input } from '@/Components/ui/Field';
import { Modal } from '@/Components/ui/Modal';
import { formatDate, formatRupiah } from '@/lib/utils';

type CashPayment = { id: number; merchant_ref: string; method: string; channel: string | null; amount: number; paid_at: string | null; received_by: string | null };

type Props = { invoice: { id: number; invoice_number: string } | null; onClose: () => void };

/** Dialog pembatalan pembayaran manual, tunai atau transfer (khusus Owner): pilih pembayaran, isi alasan wajib, lalu konfirmasi. */
export function VoidPaymentModal({ invoice, onClose }: Props) {
    const [payments, setPayments] = useState<CashPayment[] | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [selected, setSelected] = useState<number | null>(null);
    const form = useForm({ reason: '' });

    useEffect(() => {
        setPayments(null);
        setLoadError(null);
        setSelected(null);
        form.reset();
        form.clearErrors();

        if (!invoice) {
            return;
        }

        const controller = new AbortController();

        fetch(`/invoices/${invoice.id}/cash-payments`, { headers: { Accept: 'application/json' }, signal: controller.signal })
            .then(async (response) => {
                if (!response.ok) {
                    throw new Error('Gagal memuat daftar pembayaran.');
                }

                const data: CashPayment[] = await response.json();
                setPayments(data);
                setSelected(data.length === 1 ? data[0].id : null);
            })
            .catch((exception: Error) => exception.name !== 'AbortError' && setLoadError(exception.message));

        return () => controller.abort();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [invoice?.id]);

    const submit = (event: React.FormEvent) => {
        event.preventDefault();

        if (selected !== null) {
            form.post(`/payments/${selected}/void`, { preserveScroll: true, onSuccess: onClose });
        }
    };

    return (
        <Modal
            open={invoice !== null}
            title={`Batalkan pembayaran${invoice ? ` · ${invoice.invoice_number}` : ''}`}
            description="Pembayaran dibatalkan dan invoice dibuka kembali. Tindakan ini dicatat di Audit Log."
            onClose={onClose}
            footer={
                <>
                    <Button variant="close" onClick={onClose}>
                        Batal
                    </Button>
                    <Button variant="danger" type="submit" form="void-payment-form" disabled={form.processing || selected === null || form.data.reason.trim() === ''}>
                        {form.processing ? 'Membatalkan...' : 'Batalkan pembayaran'}
                    </Button>
                </>
            }
        >
            {loadError ? (
                <p className="text-sm text-destructive">{loadError}</p>
            ) : payments === null ? (
                <p className="text-sm text-muted-foreground">Memuat...</p>
            ) : payments.length === 0 ? (
                <p className="text-sm text-muted-foreground">Tidak ada pembayaran manual yang bisa dibatalkan.</p>
            ) : (
                <form id="void-payment-form" onSubmit={submit} className="space-y-4">
                    <div className="space-y-2">
                        {payments.map((payment) => (
                            <label key={payment.id} className="flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm has-[:checked]:border-primary has-[:checked]:bg-muted/50">
                                <input type="radio" name="payment" checked={selected === payment.id} onChange={() => setSelected(payment.id)} />
                                <span className="num font-medium">{formatRupiah(payment.amount)}</span>
                                <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase">{payment.method === 'transfer' ? 'Transfer' : 'Tunai'}</span>
                                <span className="text-xs text-muted-foreground">
                                    {payment.paid_at ? formatDate(payment.paid_at) : '-'} · {payment.received_by ?? 'Tidak diketahui'} · {payment.merchant_ref}{payment.channel ? ` · ${payment.channel}` : ''}
                                </span>
                            </label>
                        ))}
                    </div>
                    <Field label="Alasan pembatalan" error={form.errors.reason ?? (form.errors as Record<string, string>).payment}>
                        <Input value={form.data.reason} maxLength={255} onChange={(event) => form.setData('reason', event.target.value)} required />
                    </Field>
                </form>
            )}
        </Modal>
    );
}
