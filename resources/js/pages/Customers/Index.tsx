import { Link, router } from '@inertiajs/react';
import { Activity, ArrowDown, ArrowUp, CalendarClock, FilePlus2, MessageCircle, Pencil, Plus, ShieldCheck, ShieldOff, Trash2, UserCog } from 'lucide-react';
import { useEffect, useState } from 'react';

import { ConfirmDeleteModal } from '@/Components/ConfirmDelete';
import { PageHeader } from '@/Components/PageHeader';
import { RouterTrafficModal } from '@/Components/RouterTrafficModal';
import { ManualInvoiceModal } from '@/Components/ManualInvoiceModal';
import { ManualWhatsappModal } from '@/Components/ManualWhatsappModal';
import { PaymentExtensionModal } from '@/Components/PaymentExtensionModal';
import { SearchInput } from '@/Components/SearchInput';
import { type ActionItem, ActionMenu } from '@/Components/ui/ActionMenu';
import { Badge, StatusBadge } from '@/Components/ui/Badge';
import { Button, buttonClass } from '@/Components/ui/Button';
import { Card } from '@/Components/ui/Card';
import { Select } from '@/Components/ui/Field';
import { Modal } from '@/Components/ui/Modal';
import { Pagination } from '@/Components/ui/Pagination';
import { EmptyState, Table, TableWrap, Td, SortTh, Th } from '@/Components/ui/Table';
import type { Paginated } from '@/types';
import { useCan } from '@/Hooks/useCan';
import { useServerSort } from '@/Hooks/useSort';
import { formatBytes, formatDate } from '@/lib/utils';

type CustomerRow = {
    id: number;
    customer_code: string;
    name: string;
    whatsapp: string;
    pppoe_username: string;
    billing_cycle: string;
    billing_day: number;
    status: string;
    promise_to_pay_until: string | null;
    is_isolation_bypassed: boolean;
    router: { name: string } | null;
    package: { name: string } | null;
    odp: { name: string } | null;
    mitra: { id: number; name: string } | null;
    usage: { download: number; upload: number };
};

type Props = {
    customers: Paginated<CustomerRow>;
    routers: { id: number; name: string }[];
    mitras: { id: number; name: string }[];
    can_assign_mitra: boolean;
    filters: { pemilik: string; search: string; status: string; router_id: string; kontak: string; bypass: string; sort: string; direction: 'asc' | 'desc' };
};

export default function CustomersIndex({ customers, routers, mitras, can_assign_mitra, filters }: Props) {
    const [selected, setSelected] = useState<number[]>([]);
    const [selectAll, setSelectAll] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [movingOpen, setMovingOpen] = useState(false);
    const [bypassing, setBypassing] = useState(false);
    const [moving, setMoving] = useState(false);
    const [moveTarget, setMoveTarget] = useState('');
    const [live, setLive] = useState<{ id: number; name: string; usage: { download: number; upload: number } } | null>(null);

    // Pilihan hanya berlaku untuk halaman dan filter yang sedang dilihat.
    useEffect(() => {
        setSelected([]);
        setSelectAll(false);
    }, [customers.current_page, filters.search, filters.status, filters.router_id, filters.pemilik, filters.kontak, filters.bypass]);

    const pageIds = customers.data.map((customer) => customer.id);
    const pageSelected = pageIds.length > 0 && pageIds.every((id) => selected.includes(id));
    const selectedCount = selectAll ? customers.total : selected.length;

    const togglePage = (checked: boolean) => {
        setSelected(checked ? pageIds : []);
        setSelectAll(false);
    };

    const toggleOne = (id: number, checked: boolean) => {
        setSelected((current) => (checked ? [...current, id] : current.filter((item) => item !== id)));
        setSelectAll(false);
    };

    const selectionData = () => (selectAll ? { select_all: true, search: filters.search || undefined, status: filters.status || undefined, router_id: filters.router_id || undefined, kontak: filters.kontak || undefined, pemilik: filters.pemilik || undefined, bypass: filters.bypass || undefined } : { ids: selected });

    const bypassSelected = (enabled: boolean) =>
        router.post(
            '/customers/isolation-bypass',
            { ...selectionData(), enabled },
            {
                preserveScroll: true,
                onStart: () => setBypassing(true),
                onFinish: () => setBypassing(false),
                onSuccess: () => {
                    setSelected([]);
                    setSelectAll(false);
                },
            },
        );

    const moveSelected = () =>
        router.post(
            '/customers/move-owner',
            { ...selectionData(), mitra_id: moveTarget || null },
            {
                preserveScroll: true,
                onStart: () => setMoving(true),
                onFinish: () => {
                    setMoving(false);
                    setMovingOpen(false);
                },
                onSuccess: () => {
                    setSelected([]);
                    setSelectAll(false);
                },
            },
        );

    const deleteSelected = () =>
        router.delete('/customers', {
            data: selectionData(),
            preserveScroll: true,
            onStart: () => setDeleting(true),
            onFinish: () => {
                setDeleting(false);
                setConfirming(false);
            },
            onSuccess: () => {
                setSelected([]);
                setSelectAll(false);
            },
        });

    const applyFilter = (key: 'status' | 'router_id' | 'kontak' | 'pemilik' | 'bypass', value: string) =>
        router.get('/customers', { ...filters, [key]: value || undefined, search: filters.search || undefined, sort: filters.sort || undefined, direction: filters.sort ? filters.direction : undefined, page: undefined }, { preserveState: true, replace: true });

    const sort = useServerSort();
    const can = useCan();
    const [extending, setExtending] = useState<{ id: number; name: string } | null>(null);
    const [invoicing, setInvoicing] = useState<{ id: number; name: string } | null>(null);
    const [messaging, setMessaging] = useState<{ id: number; name: string } | null>(null);
    const [removing, setRemoving] = useState<{ id: number; name: string } | null>(null);
    // Nama terakhir disimpan agar judul dialog tidak kosong selama animasi tutup.
    const [removeOpen, setRemoveOpen] = useState(false);

    const rowActions = (customer: CustomerRow): ActionItem[] => {
        const target = { id: customer.id, name: customer.name };
        const serviced = customer.status !== 'inactive';
        const billable = serviced && can('payments.collect');

        return [
            ...(serviced ? [{ label: 'Live trafik', icon: Activity, tone: 'sky' as const, onSelect: () => setLive({ ...target, usage: customer.usage }) }] : []),
            ...(billable
                ? [
                      { label: 'Kirim WhatsApp', icon: MessageCircle, tone: 'emerald' as const, onSelect: () => setMessaging(target) },
                      { label: 'Buat tagihan', icon: FilePlus2, tone: 'violet' as const, onSelect: () => setInvoicing(target) },
                      { label: 'Janji Bayar', icon: CalendarClock, tone: 'amber' as const, onSelect: () => setExtending(target) },
                  ]
                : []),
            {
                label: 'Hapus pelanggan',
                icon: Trash2,
                tone: 'rose' as const,
                onSelect: () => {
                    setRemoving(target);
                    setRemoveOpen(true);
                },
            },
        ];
    };

    return (
        <>
            <PageHeader
                title="Data Pelanggan"
                description="Pelanggan PPPoE beserta paket, router, dan status layanannya."
                actions={
                    <Link href="/customers/create" className={buttonClass('add')}>
                        <Plus className="size-4" /> Tambah Pelanggan
                    </Link>
                }
            />

            <Card>
                <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:flex-wrap sm:items-center">
                    <SearchInput value={filters.search} placeholder="Cari nama, kode, username, WhatsApp..." extra={{ pemilik: filters.pemilik || undefined, status: filters.status || undefined, router_id: filters.router_id || undefined, kontak: filters.kontak || undefined, bypass: filters.bypass || undefined, sort: filters.sort || undefined, direction: filters.sort ? filters.direction : undefined }} />
                    <Select className="sm:w-48" value={filters.router_id} onChange={(event) => applyFilter('router_id', event.target.value)} aria-label="Filter router">
                        <option value="">Semua router</option>
                        {routers.map((item) => (
                            <option key={item.id} value={item.id}>
                                {item.name}
                            </option>
                        ))}
                    </Select>
                    <Select className="sm:w-44" value={filters.status} onChange={(event) => applyFilter('status', event.target.value)} aria-label="Filter status">
                        <option value="">Semua status</option>
                        <option value="active">Aktif</option>
                        <option value="isolated">Isolir</option>
                        <option value="inactive">Nonaktif</option>
                    </Select>
                    <Select className="sm:w-48" value={filters.pemilik} onChange={(event) => applyFilter('pemilik', event.target.value)} aria-label="Filter pemilik">
                        <option value="">Semua pemilik</option>
                        <option value="saya">Milik Owner</option>
                        {mitras.map((item) => (
                            <option key={item.id} value={item.id}>
                                Mitra {item.name}
                            </option>
                        ))}
                    </Select>
                    <Select className="sm:w-52" value={filters.bypass} onChange={(event) => applyFilter('bypass', event.target.value)} aria-label="Filter bypass isolir">
                        <option value="">Dengan & tanpa bypass</option>
                        <option value="1">Bypass isolir saja</option>
                    </Select>
                </div>
                {selectedCount > 0 && (
                    <div className="flex flex-col gap-2 border-b bg-accent/40 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
                        <div>
                            <span className="num font-medium">{selectedCount}</span> pelanggan dipilih
                            {!selectAll && pageSelected && customers.total > pageIds.length && (
                                <button type="button" className="ml-2 font-medium text-primary hover:underline" onClick={() => setSelectAll(true)}>
                                    Pilih semua {customers.total} hasil
                                </button>
                            )}
                            {selectAll && (
                                <button type="button" className="ml-2 font-medium text-primary hover:underline" onClick={() => togglePage(true)}>
                                    Hanya halaman ini
                                </button>
                            )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <Button variant="outline" size="sm" onClick={() => togglePage(false)}>
                                Batal pilih
                            </Button>
                            <Button variant="secondary" size="sm" onClick={() => bypassSelected(true)} disabled={bypassing}>
                                <ShieldCheck className="size-3.5" /> Aktifkan bypass
                            </Button>
                            <Button variant="secondary" size="sm" onClick={() => bypassSelected(false)} disabled={bypassing}>
                                <ShieldOff className="size-3.5" /> Matikan bypass
                            </Button>
                            {can_assign_mitra && (
                                <Button variant="secondary" size="sm" onClick={() => setMovingOpen(true)}>
                                    <UserCog className="size-3.5" /> Pindah pemilik
                                </Button>
                            )}
                            <Button variant="danger" size="sm" onClick={() => setConfirming(true)}>
                                <Trash2 className="size-3.5" /> Hapus terpilih
                            </Button>
                        </div>
                    </div>
                )}
                {customers.data.length === 0 ? (
                    <EmptyState title="Tidak ada pelanggan" description="Ubah filter pencarian atau tambahkan pelanggan baru." />
                ) : (
                    <TableWrap>
                        <Table>
                            <thead>
                                <tr>
                                    <Th className="w-10">
                                        <input type="checkbox" checked={pageSelected} onChange={(event) => togglePage(event.target.checked)} aria-label="Pilih semua di halaman ini" className="size-4 rounded border-input accent-[var(--primary)]" />
                                    </Th>
                                    <SortTh column="customer_code" state={sort}>ID</SortTh>
                                    <SortTh column="name" state={sort}>Nama</SortTh>
                                    <SortTh column="whatsapp" state={sort}>WhatsApp</SortTh>
                                    <SortTh column="pppoe_username" state={sort}>Username PPPoE</SortTh>
                                    <SortTh column="package" state={sort}>Paket</SortTh>
                                    <SortTh column="router" state={sort}>Router / ODP</SortTh>
                                    <SortTh column="usage" state={sort}>Pemakaian bulan ini</SortTh>
                                    <SortTh column="billing_day" state={sort}>Tagihan</SortTh>
                                    <SortTh column="status" state={sort}>Status</SortTh>
                                    <Th className="text-right">Aksi</Th>
                                </tr>
                            </thead>
                            <tbody>
                                {customers.data.map((customer) => (
                                    <tr key={customer.id} className="hover:bg-muted/40">
                                        <Td>
                                            <input
                                                type="checkbox"
                                                checked={selectAll || selected.includes(customer.id)}
                                                disabled={selectAll}
                                                onChange={(event) => toggleOne(customer.id, event.target.checked)}
                                                aria-label={`Pilih ${customer.name}`}
                                                className="size-4 rounded border-input accent-[var(--primary)]"
                                            />
                                        </Td>
                                        <Td className="num text-muted-foreground">{customer.customer_code}</Td>
                                        <Td className="font-medium">
                                            {customer.name}
                                            {customer.mitra && (
                                                <Badge tone="blue" className="ml-2">
                                                    Mitra {customer.mitra.name}
                                                </Badge>
                                            )}
                                        </Td>
                                        <Td className="num text-muted-foreground">{customer.whatsapp || '-'}</Td>
                                        <Td className="num">{customer.pppoe_username}</Td>
                                        <Td>{customer.package?.name}</Td>
                                        <Td>
                                            {customer.router?.name}
                                            {customer.odp && <span className="text-muted-foreground"> · {customer.odp.name}</span>}
                                        </Td>
                                        <Td className="num whitespace-nowrap">
                                            <span className="inline-flex items-center gap-1 text-indigo-700 dark:text-indigo-300" title="Download (ke pelanggan)">
                                                <ArrowDown className="size-3" /> {formatBytes(customer.usage.download)}
                                            </span>
                                            <span className="ml-3 inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300" title="Upload (dari pelanggan)">
                                                <ArrowUp className="size-3" /> {formatBytes(customer.usage.upload)}
                                            </span>
                                        </Td>
                                        <Td className="num text-muted-foreground">
                                            {customer.billing_cycle === 'fixed' ? 'Tgl' : 'Anniv.'} {customer.billing_day}
                                        </Td>
                                        <Td className="text-center">
                                            <StatusBadge status={customer.status} />
                                            {customer.is_isolation_bypassed && (
                                                <Badge tone="blue" className="ml-1.5">
                                                    Bypass
                                                </Badge>
                                            )}
                                            {customer.promise_to_pay_until && customer.promise_to_pay_until.slice(0, 10) >= new Date().toISOString().slice(0, 10) && (
                                                <span className="num ml-2 text-[11px] text-muted-foreground">Janji s.d. {formatDate(customer.promise_to_pay_until)}</span>
                                            )}
                                        </Td>
                                        <Td>
                                            <div className="flex justify-end gap-1.5">
                                                <Link href={`/customers/${customer.id}/edit`} className={buttonClass('edit', 'sm')}>
                                                    <Pencil className="size-3.5" /> Ubah
                                                </Link>
                                                <ActionMenu title={customer.name} items={rowActions(customer)} />
                                            </div>
                                        </Td>
                                    </tr>
                                ))}
                            </tbody>
                        </Table>
                    </TableWrap>
                )}
                <Pagination meta={customers} />
            </Card>

            <ConfirmDeleteModal
                open={removeOpen}
                onClose={() => setRemoveOpen(false)}
                url={`/customers/${removing?.id}`}
                title={`Hapus ${removing?.name}?`}
                description="Pelanggan dipindahkan ke arsip dan secret PPPoE-nya dihapus dari router (sesi aktif diputus). Riwayat tagihan dan pembayaran tetap tersimpan."
            />
            <PaymentExtensionModal customer={extending} onClose={() => setExtending(null)} />
            <ManualInvoiceModal customer={invoicing} onClose={() => setInvoicing(null)} />
            <ManualWhatsappModal customer={messaging} onClose={() => setMessaging(null)} />
            <RouterTrafficModal customer={live} onClose={() => setLive(null)} />

            <Modal
                open={movingOpen}
                title={`Pindah pemilik ${selectedCount} pelanggan`}
                onClose={() => setMovingOpen(false)}
                footer={
                    <>
                        <Button variant="close" onClick={() => setMovingOpen(false)}>
                            Batal
                        </Button>
                        <Button onClick={moveSelected} disabled={moving}>
                            {moving ? 'Memindahkan...' : 'Pindahkan'}
                        </Button>
                    </>
                }
            >
                <div className="space-y-3">
                    <Select value={moveTarget} onChange={(event) => setMoveTarget(event.target.value)} aria-label="Pemilik tujuan">
                        <option value="">Owner (tanpa mitra)</option>
                        {mitras.map((item) => (
                            <option key={item.id} value={item.id}>
                                Mitra {item.name}
                            </option>
                        ))}
                    </Select>
                    <p className="text-sm text-muted-foreground">
                        Pelanggan yang dipindahkan ke mitra hanya membayar tunai lewat mitra; tagihan online yang tertunda dibatalkan.
                        {selectAll && ' Seluruh hasil sesuai filter saat ini ikut dipindahkan, termasuk di halaman lain.'}
                    </p>
                </div>
            </Modal>

            <Modal
                open={confirming}
                title={`Hapus ${selectedCount} pelanggan?`}
                onClose={() => setConfirming(false)}
                footer={
                    <>
                        <Button variant="close" onClick={() => setConfirming(false)}>
                            Batal
                        </Button>
                        <Button variant="danger" onClick={deleteSelected} disabled={deleting}>
                            {deleting ? 'Menghapus...' : `Hapus ${selectedCount} pelanggan`}
                        </Button>
                    </>
                }
            >
                <p className="text-sm text-muted-foreground">
                    Pelanggan dipindahkan ke arsip, secret PPPoE-nya dihapus dari router masing-masing (sesi aktif diputus), dan username-nya bisa dipakai lagi. Riwayat tagihan dan pembayaran tetap tersimpan.
                    {selectAll && ' Seluruh hasil sesuai filter saat ini ikut dihapus, termasuk di halaman lain.'}
                </p>
            </Modal>
        </>
    );
}

