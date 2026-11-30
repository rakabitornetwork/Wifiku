import { Head, router } from '@inertiajs/react';
import { MessageCircle, Wallet } from 'lucide-react';
import { useState } from 'react';

import { MitraShell } from '@/Components/MitraShell';
import { SearchInput } from '@/Components/SearchInput';
import { Badge, StatusBadge } from '@/Components/ui/Badge';
import { Button, buttonClass } from '@/Components/ui/Button';
import { Card } from '@/Components/ui/Card';
import { Field, Input } from '@/Components/ui/Field';
import { Modal } from '@/Components/ui/Modal';
import { Pagination } from '@/Components/ui/Pagination';
import { EmptyState } from '@/Components/ui/Table';
import { formatDate, formatRupiah } from '@/lib/utils';
import type { Paginated } from '@/types';

type OpenInvoice = { id: number; invoice_number: string; due_date: string; outstanding: number; is_overdue: boolean };

type CustomerRow = {
    id: number;
    customer_code: string;
    name: string;
    whatsapp: string | null;
    whatsapp_url: string | null;
    status: string;
    package: string | null;
    open_invoices: OpenInvoice[];
    outstanding_total: number;
};

type Props = { customers: Paginated<CustomerRow>; search: string };

type Target = { customer: string; invoice: OpenInvoice };

export default function Customers({ customers, search }: Props) {
    const [target, setTarget] = useState<Target | null>(null);
    const [amount, setAmount] = useState('');
    const [processing, setProcessing] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const open = (customer: string, invoice: OpenInvoice) => {
        setTarget({ customer, invoice });
        setAmount(String(invoice.outstanding));
        setError(null);
    };

    const close = () => setTarget(null);

    const submit = (event: React.FormEvent) => {
        event.preventDefault();

        if (!target) {
            return;
        }

        router.post(
            `/mitra/tagihan/${target.invoice.id}/bayar-tunai`,
            { amount },
            {
                preserveScroll: true,
                onStart: () => {
                    setProcessing(true);
                    setError(null);
                },
                onSuccess: close,
                onError: (errors) => setError(errors.amount ?? Object.values(errors)[0] ?? 'Pembayaran tidak dapat dicatat.'),
                onFinish: () => setProcessing(false),
            },
        );
    };

    return (
        <MitraShell>
            <Head title="Pelanggan Saya" />

            <div className="flex items-center justify-between gap-3">
                <h1 className="text-lg font-semibold">Pelanggan saya</h1>
                <span className="num text-sm text-muted-foreground">{customers.total} pelanggan</span>
            </div>
            <SearchInput value={search} placeholder="Cari nama atau kode..." />

            {customers.data.length === 0 ? (
                <Card>
                    <EmptyState title="Belum ada pelanggan" description={search ? 'Tidak ada pelanggan yang cocok dengan pencarian.' : 'Pelanggan yang ditugaskan admin kepada Anda akan tampil di sini.'} />
                </Card>
            ) : (
                <ul className="space-y-3">
                    {customers.data.map((customer) => (
                        <li key={customer.id}>
                            <Card className="p-4">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="truncate text-sm font-semibold">{customer.name}</div>
                                        <div className="num text-xs text-muted-foreground">
                                            {customer.customer_code}
                                            {customer.package && <span> · {customer.package}</span>}
                                        </div>
                                    </div>
                                    <StatusBadge status={customer.status} />
                                </div>

                                {customer.open_invoices.length === 0 ? (
                                    <p className="mt-3 text-xs text-muted-foreground">Tidak ada tagihan terbuka.</p>
                                ) : (
                                    <ul className="mt-3 divide-y rounded-lg border">
                                        {customer.open_invoices.map((invoice) => (
                                            <li key={invoice.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                                                <div className="min-w-0">
                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                        <span className="num text-xs font-medium">{invoice.invoice_number}</span>
                                                        {invoice.is_overdue && <Badge tone="red">Lewat tempo</Badge>}
                                                    </div>
                                                    <div className="text-xs text-muted-foreground">Jatuh tempo {formatDate(invoice.due_date)}</div>
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <span className="num text-sm font-semibold">{formatRupiah(invoice.outstanding)}</span>
                                                    <Button size="sm" variant="save" onClick={() => open(customer.name, invoice)}>
                                                        <Wallet className="size-3.5" /> Catat tunai
                                                    </Button>
                                                </div>
                                            </li>
                                        ))}
                                    </ul>
                                )}

                                <div className="mt-3 flex items-center justify-between gap-3">
                                    <div className="text-xs text-muted-foreground">
                                        Tertunggak <span className="num font-semibold text-foreground">{formatRupiah(customer.outstanding_total)}</span>
                                    </div>
                                    {customer.whatsapp_url && (
                                        <a href={customer.whatsapp_url} target="_blank" rel="noopener noreferrer" className={buttonClass('outline', 'sm')}>
                                            <MessageCircle className="size-3.5" /> WhatsApp
                                        </a>
                                    )}
                                </div>
                            </Card>
                        </li>
                    ))}
                </ul>
            )}
            <Pagination meta={customers} />

            <Modal
                open={target !== null}
                title="Catat pembayaran tunai"
                description={target ? `${target.customer} · ${target.invoice.invoice_number}` : undefined}
                placement="sheet"
                onClose={close}
                footer={
                    <>
                        <Button variant="close" onClick={close}>
                            Batal
                        </Button>
                        <Button type="submit" form="mitra-cash-form" variant="save" disabled={processing || amount === ''}>
                            {processing ? 'Menyimpan...' : 'Simpan pembayaran'}
                        </Button>
                    </>
                }
            >
                <form id="mitra-cash-form" onSubmit={submit} className="space-y-3">
                    <Field label="Nominal diterima (Rp)" error={error ?? undefined} hint={target ? `Sisa tagihan ${formatRupiah(target.invoice.outstanding)}` : undefined}>
                        <Input type="number" inputMode="numeric" min={1} max={target?.invoice.outstanding} value={amount} onChange={(event) => setAmount(event.target.value)} className="num" autoFocus />
                    </Field>
                </form>
            </Modal>
        </MitraShell>
    );
}
