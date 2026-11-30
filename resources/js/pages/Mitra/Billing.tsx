import { PaymentChannelPicker, type PaymentChannel } from '@/Components/PaymentChannelPicker';
import { Head, router } from '@inertiajs/react';
import { CalendarCheck, ExternalLink, LockKeyhole, Receipt } from 'lucide-react';
import { useState } from 'react';

import { MitraShell } from '@/Components/MitraShell';
import { Badge, StatusBadge } from '@/Components/ui/Badge';
import { Button, buttonClass } from '@/Components/ui/Button';
import { Card, CardHeader, StatCard } from '@/Components/ui/Card';
import { Field } from '@/Components/ui/Field';
import { Pagination } from '@/Components/ui/Pagination';
import { EmptyState } from '@/Components/ui/Table';
import { formatDate, formatRupiah } from '@/lib/utils';
import type { Paginated } from '@/types';

type InvoiceRow = {
    id: number;
    invoice_number: string;
    period_start: string;
    period_end: string;
    due_date: string;
    total: number;
    outstanding: number;
    status: string;
    is_overdue: boolean;
    checkout_url: string | null;
    paid_at: string | null;
    paid_via: string | null;
};

type Props = {
    access_until: string | null;
    monthly_fee: number;
    is_active_access: boolean;
    invoices: Paginated<InvoiceRow>;
    payment: { available: boolean; channels: PaymentChannel[] };
};

const isOpen = (invoice: InvoiceRow): boolean => invoice.status === 'unpaid' || invoice.status === 'partial';

export default function Billing({ access_until, monthly_fee, is_active_access, invoices, payment }: Props) {
    const [channel, setChannel] = useState(payment.channels[0]?.code ?? '');
    const [paying, setPaying] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);

    const hasOpen = invoices.data.some(isOpen);

    const pay = (invoice: InvoiceRow) =>
        router.post(
            `/mitra/tagihan-akses/${invoice.id}/bayar`,
            { channel },
            {
                preserveScroll: true,
                onStart: () => {
                    setPaying(invoice.id);
                    setError(null);
                },
                onError: (errors) => setError(Object.values(errors)[0] ?? 'Pembayaran tidak dapat diproses.'),
                onFinish: () => setPaying(null),
            },
        );

    return (
        <MitraShell>
            <Head title="Tagihan Akses" />

            {!is_active_access && (
                <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300">
                    <LockKeyhole className="mt-0.5 size-4 shrink-0" />
                    <div>
                        <div className="font-semibold">Akses Anda terkunci</div>
                        <p className="mt-0.5">Masa akses sudah berakhir. Bayar tagihan akses di bawah ini untuk membuka kembali daftar pelanggan dan pencatatan tunai.</p>
                    </div>
                </div>
            )}

            <StatCard
                tone={is_active_access ? 'green' : 'red'}
                label="Akses berlaku sampai"
                value={monthly_fee === 0 ? 'Gratis' : formatDate(access_until)}
                hint={monthly_fee === 0 ? 'Tanpa biaya akses' : `Biaya akses ${formatRupiah(monthly_fee)} per bulan`}
                icon={<CalendarCheck className="size-4" />}
            />

            <Card>
                <CardHeader title="Tagihan akses" description="Bayar lewat QRIS atau Virtual Account. Akses diperpanjang otomatis setelah pembayaran diterima." action={<Receipt className="size-4 text-muted-foreground" />} />
                {hasOpen &&
                    (payment.available ? (
                        <div className="border-b px-5 py-3">
                            <Field label="Metode pembayaran">
                                <PaymentChannelPicker channels={payment.channels} value={channel} onChange={setChannel} />
                            </Field>
                        </div>
                    ) : (
                        <p className="border-b bg-amber-500/10 px-5 py-3 text-sm">Pembayaran online belum tersedia. Silakan hubungi admin untuk membayar.</p>
                    ))}
                {error && <p className="border-b bg-destructive/10 px-5 py-2 text-sm text-destructive">{error}</p>}

                {invoices.data.length === 0 ? (
                    <EmptyState title="Belum ada tagihan" description="Tagihan akses bulanan terbit otomatis menjelang masa akses habis." />
                ) : (
                    <ul className="divide-y">
                        {invoices.data.map((invoice) => (
                            <li key={invoice.id} className="space-y-2 px-5 py-4">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="num text-sm font-medium">{invoice.invoice_number}</span>
                                            {isOpen(invoice) && invoice.is_overdue && <Badge tone="red">Lewat tempo</Badge>}
                                        </div>
                                        <div className="num text-xs text-muted-foreground">
                                            {formatDate(invoice.period_start)} – {formatDate(invoice.period_end)}
                                        </div>
                                        <div className="text-xs text-muted-foreground">{invoice.paid_at ? `Dibayar ${formatDate(invoice.paid_at)}${invoice.paid_via ? ` (${invoice.paid_via})` : ''}` : `Jatuh tempo ${formatDate(invoice.due_date)}`}</div>
                                    </div>
                                    <div className="flex flex-col items-end gap-1">
                                        <span className="num text-sm font-semibold">{formatRupiah(isOpen(invoice) ? invoice.outstanding : invoice.total)}</span>
                                        <StatusBadge status={invoice.status} />
                                    </div>
                                </div>
                                {isOpen(invoice) && (
                                    <div className="flex items-center justify-end gap-2">
                                        {invoice.checkout_url && (
                                            <a href={invoice.checkout_url} className={buttonClass('outline', 'sm')} title="Transaksi sebelumnya masih berlaku">
                                                <ExternalLink className="size-3.5" /> Lanjutkan
                                            </a>
                                        )}
                                        <Button size="sm" onClick={() => pay(invoice)} disabled={!payment.available || !channel || paying !== null}>
                                            {paying === invoice.id ? 'Menyiapkan...' : 'Bayar'}
                                        </Button>
                                    </div>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
                <Pagination meta={invoices} />
            </Card>
        </MitraShell>
    );
}
