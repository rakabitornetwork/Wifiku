import { AlertTriangle, Receipt, Router, Ticket, TicketCheck, UserCheck, Users, Wifi } from 'lucide-react';
import type { ReactNode } from 'react';

import { RouterLastChecked } from '@/Components/RouterLastChecked';
import { ActivityWidget, AttentionWidget, CollectionWidget, FinanceWidget, OverdueWidget, PppoeOfflineWidget, UsageRankingWidget, UpcomingWidget, VoucherTodayWidget, WeakSignalWidget, type Widgets } from '@/Components/dashboard/Widgets';
import { PageHeader } from '@/Components/PageHeader';
import { Card, CardHeader, StatCard } from '@/Components/ui/Card';
import { StatusBadge } from '@/Components/ui/Badge';
import { EmptyState, Table, TableWrap, Td, SortTh, Th } from '@/Components/ui/Table';
import { formatNumber, formatRupiah } from '@/lib/utils';
import { useClientSort } from '@/Hooks/useSort';

type Props = {
    stats: {
        customers_active: number;
        customers_isolated: number;
        customers_inactive: number;
        routers_online: number;
        routers_total: number;
        invoices_unpaid: number;
        outstanding: number;
        vouchers_unused: number;
        vouchers_active: number;
    };
    widgets: Widgets;
    routers: { id: number; name: string; host: string; status: string; last_checked_at: string | null; offline_since: string | null; last_error: string | null }[];
};

export default function Dashboard({ stats, widgets, routers }: Props) {
    const sort = useClientSort(routers, { name: (row) => row.name, host: (row) => row.host, status: (row) => row.status, last_checked: (row) => row.last_checked_at });
    // Judul kartu dashboard lebih kecil; di HP kotak judul berwarna juga dirapatkan.
    return (
        <div className="[&_[data-slot=card-title]]:text-xs [&_[data-slot=card-title]]:font-medium max-sm:[&_[data-slot=card-header]]:gap-2 max-sm:[&_[data-slot=card-header]]:px-3 max-sm:[&_[data-slot=card-header]]:py-2 max-sm:[&_[data-slot=card-icon]]:size-7 max-sm:[&_[data-slot=card-icon]]:rounded-lg max-sm:[&_[data-slot=card-icon]_svg]:size-3.5 max-sm:[&_[data-slot=card-description]]:mt-0 max-sm:[&_[data-slot=card-description]]:text-[11px] max-sm:[&_[data-slot=card-description]]:leading-tight">
            <PageHeader title="Dashboard" description="Ringkasan operasional jaringan dan pelanggan." />

            {(widgets.finance || widgets.attention) && (
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                    {widgets.finance && <FinanceWidget data={widgets.finance} />}
                    {widgets.attention && <AttentionWidget items={widgets.attention} />}
                </div>
            )}

            <Section title="PPPoE" icon={<Wifi className="size-4" />}>
                <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:gap-4 lg:grid-cols-4">
                    <StatCard tone="blue" label="Total pelanggan" value={formatNumber(stats.customers_active + stats.customers_isolated + stats.customers_inactive)} hint={`${formatNumber(stats.customers_inactive)} nonaktif`} icon={<Users className="size-4" />} />
                    <StatCard tone="green" label="Pelanggan aktif" value={formatNumber(stats.customers_active)} hint="Layanan berjalan normal" icon={<UserCheck className="size-4" />} />
                    <StatCard tone="red" label="Pelanggan isolir" value={formatNumber(stats.customers_isolated)} hint="Menunggu pelunasan" icon={<AlertTriangle className="size-4" />} />
                    <StatCard tone="amber" label="Tagihan tertunggak" value={formatRupiah(stats.outstanding)} hint={`${formatNumber(stats.invoices_unpaid)} invoice`} icon={<Receipt className="size-4" />} />
                </div>

                {/* flex-wrap: baris terakhir melebar sendiri, sehingga tidak ada kolom kosong bila widget disembunyikan permission. */}
                <div className="mt-4 flex flex-wrap gap-4 [&>*]:min-w-0 [&>*]:flex-1 [&>*]:basis-full md:[&>*]:basis-80">
                    {widgets.collection && <CollectionWidget data={widgets.collection} />}
                    {widgets.upcoming && <UpcomingWidget data={widgets.upcoming} />}
                    {widgets.overdue && <OverdueWidget data={widgets.overdue} />}
                    {widgets.pppoe_offline && <PppoeOfflineWidget data={widgets.pppoe_offline} />}
                    {widgets.weak_signal && <WeakSignalWidget data={widgets.weak_signal} />}
                </div>

                {widgets.usage_ranking && (
                    <div className="mt-4">
                        <UsageRankingWidget data={widgets.usage_ranking} />
                    </div>
                )}
            </Section>

            <Section title="Voucher Hotspot" icon={<Ticket className="size-4" />}>
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                    <div className={widgets.voucher_today ? 'grid content-start gap-4' : 'grid gap-4 sm:grid-cols-2 lg:col-span-3'}>
                        <StatCard tone="violet" label="Voucher belum dipakai" value={formatNumber(stats.vouchers_unused)} hint="Stok voucher hotspot" icon={<Ticket className="size-4" />} />
                        <StatCard tone="green" label="Voucher aktif" value={formatNumber(stats.vouchers_active)} hint="Sedang dalam masa berlaku" icon={<TicketCheck className="size-4" />} />
                    </div>
                    {widgets.voucher_today && (
                        <div className="grid min-w-0 lg:col-span-2">
                            <VoucherTodayWidget data={widgets.voucher_today} />
                        </div>
                    )}
                </div>
            </Section>

            <div className="mt-8 mb-3">
                <StatCard tone="cyan" label="Router online" value={`${stats.routers_online}/${stats.routers_total}`} hint="Status koneksi API" icon={<Router className="size-4" />} />
            </div>

            <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
                <Card className={widgets.activity ? 'lg:col-span-2' : 'lg:col-span-3'}>
                    <CardHeader tone="cyan" icon={<Router />} title="Status router" description="Multi-NAS yang terhubung ke sistem." />
                    {routers.length === 0 ? (
                        <EmptyState title="Belum ada router" description="Tambahkan router MikroTik pertama di menu Manajemen Router." />
                    ) : (
                        <TableWrap>
                            <Table>
                                <thead>
                                    <tr>
                                        <SortTh column="name" state={sort}>Router</SortTh>
                                        <SortTh column="host" state={sort}>Host</SortTh>
                                        <SortTh column="status" state={sort}>Status</SortTh>
                                        <SortTh column="last_checked" state={sort}>Terakhir dicek</SortTh>
                                    </tr>
                                </thead>
                                <tbody>
                                    {sort.rows.map((router) => (
                                        <tr key={router.id}>
                                            <Td className="font-medium">{router.name}</Td>
                                            <Td className="num text-muted-foreground">{router.host}</Td>
                                            <Td className="text-center">
                                                <StatusBadge status={router.status} />
                                            </Td>
                                            <Td className="text-muted-foreground">
                                                <RouterLastChecked status={router.status} lastCheckedAt={router.last_checked_at} offlineSince={router.offline_since} lastError={router.last_error} />
                                            </Td>
                                        </tr>
                                    ))}
                                </tbody>
                            </Table>
                        </TableWrap>
                    )}
                </Card>
                {widgets.activity && <ActivityWidget items={widgets.activity} />}
            </div>
        </div>
    );
}

function Section({ title, icon, children }: { title: string; icon: ReactNode; children: ReactNode }) {
    return (
        <section className="mt-8">
            <h2 className="mb-3 flex items-center gap-2 text-base font-semibold tracking-tight">
                <span className="flex size-7 items-center justify-center rounded-lg bg-primary/10 text-primary">{icon}</span>
                {title}
                <span className="h-px flex-1 bg-border" />
            </h2>
            {children}
        </section>
    );
}
