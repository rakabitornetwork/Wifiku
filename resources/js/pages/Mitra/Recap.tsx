import { Head, router } from '@inertiajs/react';
import { Banknote } from 'lucide-react';

import { MitraShell } from '@/Components/MitraShell';
import { Card, CardHeader, StatCard } from '@/Components/ui/Card';
import { Input } from '@/Components/ui/Field';
import { EmptyState } from '@/Components/ui/Table';
import { formatRupiah } from '@/lib/utils';

type PaymentRow = {
    id: number;
    invoice_number: string | null;
    customer_name: string | null;
    amount: number;
    paid_at: string | null;
    received_by: string | null;
};

type Props = { month: string; total: number; payments: PaymentRow[] };

const formatDateTime = (value: string | null): string =>
    value ? new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(value)) : '-';

export default function Recap({ month, total, payments }: Props) {
    return (
        <MitraShell>
            <Head title="Rekap Bulanan" />

            <div className="flex items-center justify-between gap-3">
                <h1 className="text-lg font-semibold">Rekap tunai</h1>
                <Input type="month" value={month} onChange={(event) => event.target.value && router.get('/mitra/rekap', { bulan: event.target.value }, { preserveScroll: true })} className="num w-44" aria-label="Bulan" />
            </div>

            <StatCard tone="green" label="Total diterima" value={formatRupiah(total)} hint={`${payments.length} pembayaran`} icon={<Banknote className="size-4" />} />

            <Card>
                <CardHeader tone="green" icon={<Banknote />} title="Daftar pembayaran" description="Uang tunai yang Anda catat pada bulan ini." />
                {payments.length === 0 ? (
                    <EmptyState title="Belum ada pembayaran" description="Pembayaran tunai yang dicatat pada bulan ini akan tampil di sini." />
                ) : (
                    <ul className="divide-y">
                        {payments.map((payment) => (
                            <li key={payment.id} className="flex items-center justify-between gap-3 px-5 py-3">
                                <div className="min-w-0">
                                    <div className="truncate text-sm font-medium">{payment.customer_name ?? '-'}</div>
                                    <div className="num truncate text-xs text-muted-foreground">{payment.invoice_number}</div>
                                    <div className="text-xs text-muted-foreground">
                                        {formatDateTime(payment.paid_at)}
                                        {payment.received_by && <span> · {payment.received_by}</span>}
                                    </div>
                                </div>
                                <span className="num shrink-0 text-sm font-semibold">{formatRupiah(payment.amount)}</span>
                            </li>
                        ))}
                    </ul>
                )}
            </Card>
        </MitraShell>
    );
}
