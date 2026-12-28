import { Link, router, useForm } from '@inertiajs/react';
import { Megaphone, MapPin, Pencil, Plus, RotateCcw, Route } from 'lucide-react';
import L from 'leaflet';
import { type FormEvent, useMemo, useState } from 'react';

import { ConfirmDelete } from '@/Components/ConfirmDelete';
import { CustomerPicker, type CustomerOption } from '@/Components/CustomerPicker';
import { customerColors, type MapCustomer, type MapOdp, MapView } from '@/Components/MapView';
import { PageHeader } from '@/Components/PageHeader';
import { TopologyTabs } from '@/Components/TopologyTabs';
import { Badge } from '@/Components/ui/Badge';
import { Button, buttonClass } from '@/Components/ui/Button';
import { Card, CardHeader } from '@/Components/ui/Card';
import { Checkbox, Field, Input, Select, Textarea } from '@/Components/ui/Field';
import { Modal } from '@/Components/ui/Modal';
import { EmptyState, Table, TableWrap, Td, SortTh, Th } from '@/Components/ui/Table';
import { useCan } from '@/Hooks/useCan';
import { useClientSort } from '@/Hooks/useSort';

type OdpRow = MapOdp & { router_id: number; parent_odp_id: number | null; description: string | null; router: { name: string } };

type Props = { odps: OdpRow[]; customers: MapCustomer[]; routers: { id: number; name: string }[] };

const emptyForm = { router_id: '', parent_odp_id: '', name: '', code: '', latitude: '', longitude: '', total_ports: '8', description: '' };

export default function TopologyIndex({ odps, customers, routers }: Props) {
    const sort = useClientSort(odps, { code: (row) => row.code, name: (row) => row.name, router: (row) => row.router.name, ports: (row) => (row.total_ports > 0 ? row.customers_count / row.total_ports : 0), status: (row) => row.open_outages_count });
    const can = useCan();
    const canManage = can('topology.manage');
    const [editing, setEditing] = useState<OdpRow | null>(null);
    const [open, setOpen] = useState(false);
    const [picking, setPicking] = useState(false);
    const [showCustomers, setShowCustomers] = useState(true);
    const [showLines, setShowLines] = useState(true);
    const [editLines, setEditLines] = useState(false);
    const [selectedId, setSelectedId] = useState<number | null>(null);
    const form = useForm(emptyForm);
    const selectedCustomer = customers.find((customer) => customer.id === selectedId);

    const saveCable = (customerId: number, path: [number, number][] | null) => {
        router.put(`/topology/customers/${customerId}/cable-route`, { path }, { preserveScroll: true, preserveState: true, only: ['customers'] });
    };

    const saveOdpLocation = (odpId: number, latitude: number, longitude: number) => {
        router.put(`/topology/odps/${odpId}/location`, { latitude, longitude }, { preserveScroll: true, preserveState: true, only: ['odps'] });
    };

    const saveCustomerLocation = (customerId: number, latitude: number, longitude: number) => {
        router.put(`/topology/customers/${customerId}/location`, { latitude, longitude }, { preserveScroll: true, preserveState: true, only: ['customers'] });
    };

    const [placing, setPlacing] = useState<{ latitude: number; longitude: number } | null>(null);
    const [placedCustomer, setPlacedCustomer] = useState<CustomerOption | null>(null);
    const [placeProcessing, setPlaceProcessing] = useState(false);

    const [placedOdpId, setPlacedOdpId] = useState<number | null>(null);

    const closePlacing = () => {
        setPlacing(null);
        setPlacedCustomer(null);
        setPlacedOdpId(null);
    };

    /** ODP satu router dengan pelanggan yang dipilih, diurutkan dari yang terdekat ke titik yang diklik. */
    const nearbyOdps = useMemo(() => {
        if (!placing || !placedCustomer) {
            return [];
        }

        const origin = L.latLng(placing.latitude, placing.longitude);

        return odps
            .filter((odp) => odp.router_id === placedCustomer.router_id && odp.latitude !== null && odp.longitude !== null)
            .map((odp) => ({ odp, distance: origin.distanceTo(L.latLng(Number(odp.latitude), Number(odp.longitude))) }))
            .sort((a, b) => a.distance - b.distance)
            .slice(0, 5);
    }, [placing, placedCustomer, odps]);

    const pickPlacedCustomer = (customer: CustomerOption | null) => {
        setPlacedCustomer(customer);
        setPlacedOdpId(customer?.odp_id ?? null);
    };

    const placeCustomer = () => {
        if (!placing || !placedCustomer) {
            return;
        }

        router.put(
            `/topology/customers/${placedCustomer.id}/location`,
            { latitude: placing.latitude, longitude: placing.longitude, odp_id: placedOdpId },
            { preserveScroll: true, preserveState: true, only: ['customers'], onStart: () => setPlaceProcessing(true), onFinish: () => setPlaceProcessing(false), onSuccess: closePlacing },
        );
    };

    const openCreate = () => {
        setEditing(null);
        form.setData(emptyForm);
        form.clearErrors();
        setOpen(true);
    };

    const openEdit = (odp: OdpRow) => {
        setEditing(odp);
        form.setData({
            router_id: String(odp.router_id),
            parent_odp_id: odp.parent_odp_id ? String(odp.parent_odp_id) : '',
            name: odp.name,
            code: odp.code,
            latitude: odp.latitude ?? '',
            longitude: odp.longitude ?? '',
            total_ports: String(odp.total_ports),
            description: odp.description ?? '',
        });
        form.clearErrors();
        setOpen(true);
    };

    const onPick = (latitude: number, longitude: number) => {
        form.setData((current) => ({ ...current, latitude: String(latitude), longitude: String(longitude) }));
        setPicking(false);
        setOpen(true);
    };

    const submit = (event: FormEvent) => {
        event.preventDefault();
        const options = { preserveScroll: true, onSuccess: () => setOpen(false) };

        if (editing) {
            form.put(`/odps/${editing.id}`, options);
        } else {
            form.post('/odps', options);
        }
    };

    const withoutCoordinates = odps.filter((odp) => odp.latitude === null).length;

    return (
        <>
            <PageHeader
                title="Peta Topologi & ODP"
                description="Titik ODP, lokasi pelanggan, dan tarikan kabel dari ODP ke rumah pelanggan."
                actions={
                    canManage && (
                        <Button variant="add" onClick={openCreate}>
                            <Plus className="size-4" /> Tambah ODP
                        </Button>
                    )
                }
            />

            <TopologyTabs />

            <Card className="mb-4 overflow-hidden">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b px-4 py-3">
                    <Checkbox label="Pelanggan" checked={showCustomers} onChange={setShowCustomers} />
                    <Checkbox label="Garis kabel" checked={showLines} onChange={setShowLines} />
                    {canManage && showLines && (
                        <Checkbox
                            label="Atur jalur kabel"
                            checked={editLines}
                            onChange={(value) => {
                                setEditLines(value);
                                setSelectedId(null);
                            }}
                        />
                    )}
                    <div className="ml-auto flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                        <Legend color="#10b981" label="ODP normal" square />
                        <Legend color="#f59e0b" label="ODP penuh" square />
                        <Legend color="#ef4444" label="Gangguan" square />
                        <Legend color={customerColors.online} label="Pelanggan online" />
                        <Legend color={customerColors.offline} label="Offline" />
                        <Legend color={customerColors.unknown} label="Tidak diketahui" />
                        <Legend color={customerColors.isolated} label="Terisolir" />
                    </div>
                </div>
                {picking && (
                    <div className="flex items-center justify-between gap-3 border-b bg-accent px-4 py-2 text-sm text-accent-foreground">
                        <span className="flex items-center gap-2">
                            <MapPin className="size-4" /> Klik lokasi ODP pada peta.
                        </span>
                        <Button
                            size="sm"
                            variant="close"
                            onClick={() => {
                                setPicking(false);
                                setOpen(true);
                            }}
                        >
                            Batal
                        </Button>
                    </div>
                )}
                {editLines && showLines && (
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b bg-accent px-4 py-2 text-sm text-accent-foreground">
                        <span className="flex items-center gap-2">
                            <Route className="size-4 shrink-0" />
                            {selectedCustomer
                                ? `${selectedCustomer.name}: seret titik tengah (putih) untuk membelokkan kabel, seret titik oranye untuk menggeser, klik dua kali untuk menghapus.`
                                : 'Klik sebuah garis kabel untuk mengatur jalurnya, atau seret titik pelanggan atau ODP untuk memindahkan lokasinya.'}
                        </span>
                        {selectedCustomer && (
                            <span className="flex gap-2">
                                {selectedCustomer.cable_path && selectedCustomer.cable_path.length > 0 && (
                                    <Button size="sm" variant="outline" onClick={() => saveCable(selectedCustomer.id, null)}>
                                        <RotateCcw className="size-3.5" /> Luruskan
                                    </Button>
                                )}
                                <Button size="sm" variant="outline" onClick={() => setSelectedId(null)}>
                                    Selesai
                                </Button>
                            </span>
                        )}
                    </div>
                )}
                <MapView
                    odps={odps}
                    customers={customers}
                    showCustomers={showCustomers}
                    showLines={showLines}
                    pickMode={picking}
                    onPick={onPick}
                    editLines={editLines && showLines}
                    selectedCustomerId={selectedId}
                    onSelectCustomer={setSelectedId}
                    onCableChange={saveCable}
                    onCustomerMove={saveCustomerLocation}
                    onOdpMove={saveOdpLocation}
                    onPlaceCustomer={canManage ? (latitude, longitude) => setPlacing({ latitude, longitude }) : undefined}
                />
            </Card>

            <Card>
                <CardHeader
                    tone="cyan"
                    icon={<Route />}
                    title="Daftar ODP"
                    description={withoutCoordinates > 0 ? `${withoutCoordinates} ODP belum memiliki koordinat dan tidak tampil di peta.` : undefined}
                />
                {odps.length === 0 ? (
                    <EmptyState title="Belum ada ODP" description="Tambahkan ODP agar pelanggan dapat dihubungkan ke titik tiangnya." />
                ) : (
                    <TableWrap>
                        <Table>
                            <thead>
                                <tr>
                                    <SortTh column="code" state={sort}>Kode</SortTh>
                                    <SortTh column="name" state={sort}>Nama</SortTh>
                                    <SortTh column="router" state={sort}>Router / POP</SortTh>
                                    <SortTh column="ports" state={sort}>Port terpakai</SortTh>
                                    <Th>Koordinat</Th>
                                    <SortTh column="status" state={sort}>Status</SortTh>
                                    <Th className="text-right">Aksi</Th>
                                </tr>
                            </thead>
                            <tbody>
                                {sort.rows.map((odp) => (
                                    <tr key={odp.id} className="hover:bg-muted/40">
                                        <Td className="num font-medium">{odp.code}</Td>
                                        <Td>{odp.name}</Td>
                                        <Td>{odp.router.name}</Td>
                                        <Td className="num">
                                            {odp.customers_count}/{odp.total_ports}
                                        </Td>
                                        <Td className="num text-muted-foreground">
                                            {odp.latitude !== null ? `${Number(odp.latitude).toFixed(5)}, ${Number(odp.longitude).toFixed(5)}` : '-'}
                                        </Td>
                                        <Td className="text-center">{odp.open_outages_count > 0 ? <Badge tone="red">Gangguan</Badge> : <Badge tone="green">Normal</Badge>}</Td>
                                        <Td>
                                            <div className="flex justify-end gap-1">
                                                {can('outages.manage') && (
                                                    <Link href={`/outages?odp=${odp.id}`} className={buttonClass('warning', 'icon')} aria-label="Umumkan gangguan" title="Umumkan gangguan ke pelanggan ODP ini">
                                                        <Megaphone className="size-4" />
                                                    </Link>
                                                )}
                                                {canManage && (
                                                    <>
                                                        <Button variant="edit" size="icon" onClick={() => openEdit(odp)} aria-label="Ubah">
                                                            <Pencil className="size-4" />
                                                        </Button>
                                                        <ConfirmDelete
                                                            url={`/odps/${odp.id}`}
                                                            title={`Hapus ${odp.code}?`}
                                                            description="ODP yang masih memiliki pelanggan, ODP turunan, atau riwayat gangguan tidak dapat dihapus."
                                                        />
                                                    </>
                                                )}
                                            </div>
                                        </Td>
                                    </tr>
                                ))}
                            </tbody>
                        </Table>
                    </TableWrap>
                )}
            </Card>

            <Modal
                open={placing !== null}
                onClose={closePlacing}
                title="Pasang pelanggan aktif di peta"
                description={placing ? `Titik ${placing.latitude}, ${placing.longitude}. Lokasi pelanggan yang dipilih akan diganti dengan titik ini.` : undefined}
                footer={
                    <>
                        <Button variant="close" onClick={closePlacing}>
                            Batal
                        </Button>
                        <Button variant="save" onClick={placeCustomer} disabled={!placedCustomer || placeProcessing}>
                            {placeProcessing ? 'Menyimpan...' : 'Pasang di sini'}
                        </Button>
                    </>
                }
            >
                <div className="flex flex-col gap-1.5">
                    <span className="text-xs font-semibold text-foreground/85">Pelanggan aktif</span>
                    <CustomerPicker value={placedCustomer} onChange={pickPlacedCustomer} status="active" />
                </div>
                {placedCustomer && (
                    <div className="mt-4 flex flex-col gap-1.5">
                        <span className="text-xs font-semibold text-foreground/85">ODP terdekat dari titik ini</span>
                        {nearbyOdps.length === 0 ? (
                            <p className="text-xs text-muted-foreground">Tidak ada ODP berkoordinat pada router pelanggan ini.</p>
                        ) : (
                            <ul className="flex flex-col gap-1">
                                {nearbyOdps.map(({ odp, distance }) => {
                                    const full = odp.customers_count >= odp.total_ports && odp.id !== placedCustomer.odp_id;

                                    return (
                                        <li key={odp.id}>
                                            <label className={`flex cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm ${placedOdpId === odp.id ? 'border-primary bg-accent' : ''}`}>
                                                <input type="radio" name="placed-odp" checked={placedOdpId === odp.id} onChange={() => setPlacedOdpId(odp.id)} />
                                                <span className="flex-1">
                                                    <span className="num text-xs text-muted-foreground">{odp.code}</span> · {odp.name}
                                                    {odp.id === placedCustomer.odp_id && <span className="ml-2 text-xs text-muted-foreground">(ODP saat ini)</span>}
                                                </span>
                                                <span className="num text-xs text-muted-foreground">
                                                    {full ? 'Penuh · ' : ''}
                                                    {odp.customers_count}/{odp.total_ports} · {distance < 1000 ? `${Math.round(distance)} m` : `${(distance / 1000).toLocaleString('id-ID', { maximumFractionDigits: 2 })} km`}
                                                </span>
                                            </label>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>
                )}
            </Modal>

            <Modal
                open={open}
                onClose={() => setOpen(false)}
                size="lg"
                title={editing ? 'Ubah ODP' : 'Tambah ODP'}
                footer={
                    <>
                        <Button variant="close" onClick={() => setOpen(false)}>
                            Batal
                        </Button>
                        <Button variant="save" type="submit" form="odp-form" disabled={form.processing}>
                            {form.processing ? 'Menyimpan...' : 'Simpan'}
                        </Button>
                    </>
                }
            >
                <form id="odp-form" onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
                    <Field label="Kode ODP" error={form.errors.code}>
                        <Input value={form.data.code} onChange={(event) => form.setData('code', event.target.value)} placeholder="ODP-001" required />
                    </Field>
                    <Field label="Nama / lokasi tiang" error={form.errors.name}>
                        <Input value={form.data.name} onChange={(event) => form.setData('name', event.target.value)} required />
                    </Field>
                    <Field label="Router / POP induk" error={form.errors.router_id}>
                        <Select value={form.data.router_id} onChange={(event) => form.setData('router_id', event.target.value)} required>
                            <option value="">Pilih router</option>
                            {routers.map((router) => (
                                <option key={router.id} value={router.id}>
                                    {router.name}
                                </option>
                            ))}
                        </Select>
                    </Field>
                    <Field label="ODP induk (opsional)" error={form.errors.parent_odp_id}>
                        <Select value={form.data.parent_odp_id} onChange={(event) => form.setData('parent_odp_id', event.target.value)}>
                            <option value="">Tanpa induk</option>
                            {odps
                                .filter((odp) => odp.id !== editing?.id)
                                .map((odp) => (
                                    <option key={odp.id} value={odp.id}>
                                        {odp.code} — {odp.name}
                                    </option>
                                ))}
                        </Select>
                    </Field>
                    <Field label="Latitude" error={form.errors.latitude}>
                        <Input inputMode="decimal" value={form.data.latitude} onChange={(event) => form.setData('latitude', event.target.value)} />
                    </Field>
                    <Field label="Longitude" error={form.errors.longitude}>
                        <Input inputMode="decimal" value={form.data.longitude} onChange={(event) => form.setData('longitude', event.target.value)} />
                    </Field>
                    <div className="sm:col-span-2">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                                setOpen(false);
                                setPicking(true);
                                window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                        >
                            <MapPin className="size-3.5" /> Pilih lokasi di peta
                        </Button>
                    </div>
                    <Field label="Kapasitas port" error={form.errors.total_ports}>
                        <Input type="number" min={1} max={144} value={form.data.total_ports} onChange={(event) => form.setData('total_ports', event.target.value)} required />
                    </Field>
                    <Field label="Keterangan" error={form.errors.description} className="sm:col-span-2">
                        <Textarea value={form.data.description} onChange={(event) => form.setData('description', event.target.value)} />
                    </Field>
                </form>
            </Modal>
        </>
    );
}

function Legend({ color, label, square = false }: { color: string; label: string; square?: boolean }) {
    return (
        <span className="inline-flex items-center gap-1.5">
            <span className={square ? 'size-2.5 rounded-[3px]' : 'size-2.5 rounded-full'} style={{ background: color }} />
            {label}
        </span>
    );
}
