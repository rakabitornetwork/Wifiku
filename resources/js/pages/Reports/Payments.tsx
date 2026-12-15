import { router } from '@inertiajs/react';
import { Banknote, Printer, Users, Wallet } from 'lucide-react';

import { PageHeader } from '@/Components/PageHeader';
import { SearchInput } from '@/Components/SearchInput';
import { buttonClass } from '@/Components/ui/Button';
import { Card, StatCard } from '@/Components/ui/Card';
import { Input, Select } from '@/Components/ui/Field';
import { Pagination } from '@/Components/ui/Pagination';
import { EmptyState, SortTh, Table, TableWrap, Td, Th } from '@/Components/ui/Table';
import { useServerSort } from '@/Hooks/useSort';
import { formatDateTime, formatNumber, formatRupiah, paymentMethodLabels } from '@/lib/utils';
import type { Paginated } from '@/types';

export type PaymentReportRow = {
    id: number;
    paid_at: string;
    payer: string;
    payer_code: string | null;
    invoice_number: string | null;
    method: string;
    channel: string | null;
    receiver: string;
    amount: number;
};

export type PaymentSummary = { total: number; count: number; payers: number; mitra_cash: number; by_method: Record<string, number> };

type Filters = { method: string; router: string; receiver: string; search: string };

type Props = {
    month: string;
    payments: Paginated<PaymentReportRow>;
    summary: PaymentSummary;
    routers: { id: number; name: string }[];
    receivers: { id: number; name: string }[];
    filters: Filters;
};

export default function PaymentsReport({ month, payments, summary, routers, receivers, filters }: Props) {
    const sort = useServerSort();
    const query = { month, method: filters.method || undefined, router: filters.router || undefined, receiver: filters.receiver || undefined, search: filters.search || undefined };
    const printUrl = `/reports/payments/print?${new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string] => Boolean(entry[1])))}`;
    const applyFilter = (changes: Partial<typeof query>) => router.get('/reports/payments', { ...query, ...changes }, { preserveState: true, replace: true });

    return (
        <>
            <PageHeader
                title="Laporan Pembayaran"
                description="Pembayaran tagihan yang sudah diterima, menurut tanggal bayar. Pembayaran yang dibatalkan tidak dihitung."
                actions={
                    <>
                        <Input type="month" className="w-44" value={month} onChange={(event) => event.target.value && applyFilter({ month: event.target.value })} aria-label="Bulan" />
                        <a href={printUrl} className={buttonClass('info', 'md')}>
                            <Printer className="size-4" /> Cetak
                        </a>
                    </>
                }
            />

            <div className="mb-4 grid gap-4 sm:grid-cols-3">
                <StatCard tone="green" label="Total diterima" value={formatRupiah(summary.total)} hint={summary.mitra_cash > 0 ? `Termasuk ${formatRupiah(summary.mitra_cash)} diterima mitra` : undefined} icon={<Wallet className="size-4" />} />
                <StatCard tone="blue" label="Pelanggan membayar" value={formatNumber(summary.payers)} hint={`${formatNumber(summary.count)} pembayaran`} icon={<Users className="size-4" />} />
                <Card className="flex items-center gap-4 p-3 sm:p-5">
                    <Banknote className="size-6 shrink-0 text-muted-foreground" />
                    <dl className="min-w-0 flex-1 text-sm">
                        {Object.entries(paymentMethodLabels).map(([method, label]) => (
                            <div key={method} className="flex justify-between gap-3">
                                <dt className="text-muted-foreground">{label}</dt>
                                <dd className="num font-semibold">{formatRupiah(summary.by_method[method] ?? 0)}</dd>
                            </div>
                        ))}
                    </dl>
                </Card>
            </div>

            <Card>
                <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:flex-wrap sm:items-center">
                    <SearchInput value={filters.search} placeholder="Cari nama, ID pelanggan, atau no. invoice..." extra={{ ...query, search: undefined }} />
                    <Select className="sm:w-44" value={filters.method} onChange={(event) => applyFilter({ method: event.target.value || undefined })} aria-label="Filter metode">
                        <option value="">Semua metode</option>
                        {Object.entries(paymentMethodLabels).map(([method, label]) => (
                            <option key={method} value={method}>
                                {label}
                            </option>
                        ))}
                    </Select>
                    <Select className="sm:w-52" value={filters.router} onChange={(event) => applyFilter({ router: event.target.value || undefined })} aria-label="Filter router">
                        <option value="">Semua router</option>
                        {routers.map((item) => (
                            <option key={item.id} value={item.id}>
                                {item.name}
                            </option>
                        ))}
                    </Select>
                    <Select className="sm:w-52" value={filters.receiver} onChange={(event) => applyFilter({ receiver: event.target.value || undefined })} aria-label="Filter admin/kasir">
                        <option value="">Semua admin/kasir</option>
                        {receivers.map((item) => (
                            <option key={item.id} value={item.id}>
                                {item.name}
                            </option>
                        ))}
                    </Select>
                </div>

                {payments.data.length === 0 ? (
                    <EmptyState title="Belum ada pembayaran" description="Tidak ada pembayaran diterima pada bulan dan filter ini." />
                ) : (
                    <TableWrap>
                        <Table>
                            <thead>
                                <tr>
                                    <SortTh column="paid_at" state={sort}>Tanggal bayar</SortTh>
                                    <Th>Pelanggan</Th>
                                    <Th>No. invoice</Th>
                                    <SortTh column="method" state={sort}>Metode</SortTh>
                                    <Th>Diterima oleh</Th>
                                    <SortTh column="amount" state={sort} className="text-right">Nominal</SortTh>
                                </tr>
                            </thead>
                            <tbody>
                                {payments.data.map((payment) => (
                                    <tr key={payment.id} className="hover:bg-muted/40">
                                        <Td className="num whitespace-nowrap">{formatDateTime(payment.paid_at)}</Td>
                                        <Td>
                                            <div className="font-medium">{payment.payer}</div>
                                            {payment.payer_code && <div className="num text-xs text-muted-foreground">{payment.payer_code}</div>}
                                        </Td>
                                        <Td className="num whitespace-nowrap">{payment.invoice_number ?? '-'}</Td>
                                        <Td>
                                            {paymentMethodLabels[payment.method] ?? payment.method}
                                            {payment.channel && <div className="text-xs text-muted-foreground">{payment.channel}</div>}
                                        </Td>
                                        <Td>{payment.receiver}</Td>
                                        <Td className="num text-right font-medium whitespace-nowrap">{formatRupiah(payment.amount)}</Td>
                                    </tr>
                                ))}
                            </tbody>
                        </Table>
                    </TableWrap>
                )}
                <Pagination meta={payments} />
            </Card>
        </>
    );
}
