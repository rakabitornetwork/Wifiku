import { Link, router } from '@inertiajs/react';
import { MessageCircle, WifiOff } from 'lucide-react';

import { useCan } from '@/Hooks/useCan';
import { PageHeader } from '@/Components/PageHeader';
import { SearchInput } from '@/Components/SearchInput';
import { Card } from '@/Components/ui/Card';
import { Select } from '@/Components/ui/Field';
import { Pagination } from '@/Components/ui/Pagination';
import { EmptyState, Table, TableWrap, Td, Th } from '@/Components/ui/Table';
import { cn, formatDuration } from '@/lib/utils';
import type { Paginated } from '@/types';

type OfflineCustomer = {
    id: number;
    customer_code: string;
    name: string;
    whatsapp: string | null;
    pppoe_username: string;
    router: string | null;
    odp: string | null;
    since: string | null;
};

type Props = {
    customers: Paginated<OfflineCustomer>;
    filters: { search: string; router_id: string };
    routers: { id: number; name: string }[];
    summary: { offline: number; tracked: number; unreachable_routers: number };
};

function offlineFor(since: string | null): string {
    if (!since) {
        return 'Belum diketahui';
    }

    return formatDuration(Math.max(1, Math.round((Date.now() - new Date(since).getTime()) / 60000)));
}

export default function CustomersOffline({ customers, filters, routers, summary }: Props) {
    const can = useCan();
    const applyRouter = (routerId: string) => router.get('/customers/offline', { router_id: routerId || undefined, search: filters.search || undefined }, { preserveState: true, replace: true });

    return (
        <>
            <PageHeader title="Pelanggan Terputus" description="Pelanggan aktif yang tidak punya sesi PPPoE di router. Diperbarui tiap menit; yang paling baru putus ada di atas." />

            <div className="mb-4 grid gap-3 sm:grid-cols-3">
                {[
                    { label: 'Terputus sekarang', value: summary.offline, tone: summary.offline > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-600 dark:text-emerald-400' },
                    { label: 'Pelanggan aktif terpantau', value: summary.tracked, tone: 'text-foreground' },
                    { label: 'Di router offline (tidak dihitung)', value: summary.unreachable_routers, tone: summary.unreachable_routers > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-muted-foreground' },
                ].map((item) => (
                    <Card key={item.label} className="p-4">
                        <div className={cn('num text-2xl font-semibold tracking-tight', item.tone)}>{item.value}</div>
                        <div className="text-xs text-muted-foreground">{item.label}</div>
                    </Card>
                ))}
            </div>

            <Card>
                <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center">
                    <SearchInput value={filters.search} placeholder="Cari nama, ID, username, atau WhatsApp..." extra={{ router_id: filters.router_id || undefined }} />
                    <Select className="sm:w-52" value={filters.router_id} onChange={(event) => applyRouter(event.target.value)} aria-label="Filter router">
                        <option value="">Semua router</option>
                        {routers.map((item) => (
                            <option key={item.id} value={item.id}>
                                {item.name}
                            </option>
                        ))}
                    </Select>
                </div>

                {customers.data.length === 0 ? (
                    <EmptyState title={summary.tracked === 0 ? 'Belum ada data sesi' : 'Tidak ada pelanggan terputus'} description={summary.tracked === 0 ? 'Data muncul setelah queue worker dan scheduler membaca sesi PPPoE dari router.' : 'Semua pelanggan aktif yang terpantau sedang tersambung.'} />
                ) : (
                    <TableWrap>
                        <Table>
                            <thead>
                                <tr>
                                    <Th>ID</Th>
                                    <Th>Pelanggan</Th>
                                    <Th>Username PPPoE</Th>
                                    <Th>Router</Th>
                                    <Th>ODP</Th>
                                    <Th>Terputus</Th>
                                    <Th className="text-center">Hubungi</Th>
                                </tr>
                            </thead>
                            <tbody>
                                {customers.data.map((customer) => {
                                    const phone = customer.whatsapp?.replace(/\D/g, '') ?? '';

                                    return (
                                        <tr key={customer.id}>
                                            <Td className="num whitespace-nowrap text-muted-foreground">{customer.customer_code}</Td>
                                            <Td className="whitespace-nowrap font-medium">
                                                {can('customers.manage') ? (
                                                    <Link href={`/customers/${customer.id}/edit`} className="hover:text-primary hover:underline">
                                                        {customer.name}
                                                    </Link>
                                                ) : (
                                                    customer.name
                                                )}
                                            </Td>
                                            <Td className="num whitespace-nowrap">{customer.pppoe_username}</Td>
                                            <Td className="whitespace-nowrap">{customer.router ?? '-'}</Td>
                                            <Td className="whitespace-nowrap">{customer.odp ?? '-'}</Td>
                                            <Td className="whitespace-nowrap">
                                                <span className="inline-flex items-center gap-1.5 font-semibold text-rose-600 dark:text-rose-400">
                                                    <WifiOff className="size-3.5" /> {offlineFor(customer.since)}
                                                </span>
                                            </Td>
                                            <Td className="text-center">
                                                {phone ? (
                                                    <a href={`https://wa.me/${phone}`} target="_blank" rel="noreferrer" className="inline-flex size-8 items-center justify-center rounded-lg text-emerald-600 hover:bg-emerald-500/10 dark:text-emerald-400" aria-label={`WhatsApp ${customer.name}`}>
                                                        <MessageCircle className="size-4" />
                                                    </a>
                                                ) : (
                                                    <span className="text-muted-foreground">-</span>
                                                )}
                                            </Td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </Table>
                    </TableWrap>
                )}
                <Pagination meta={customers} />
            </Card>
        </>
    );
}
