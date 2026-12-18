import { router, useForm, usePage } from "@inertiajs/react";
import { Banknote, CircleCheck, ExternalLink, FileText, Hourglass, ListChecks, MessageCircle, Printer, Receipt, RefreshCw, Undo2, X } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";

import { ConfirmDelete } from "@/Components/ConfirmDelete";
import { ManualWhatsappModal } from "@/Components/ManualWhatsappModal";
import { VoidPaymentModal } from "@/Components/VoidPaymentModal";
import { PaymentReceiptWhatsappModal } from "@/Components/PaymentReceiptWhatsappModal";
import { PageHeader } from "@/Components/PageHeader";
import { SearchInput } from "@/Components/SearchInput";
import { Badge, StatusBadge } from "@/Components/ui/Badge";
import { Button, buttonClass } from "@/Components/ui/Button";
import { Card, StatCard } from "@/Components/ui/Card";
import { Field, Input, Select } from "@/Components/ui/Field";
import { Modal } from "@/Components/ui/Modal";
import { Pagination } from "@/Components/ui/Pagination";
import { EmptyState, Table, TableWrap, Td, SortTh, Th } from "@/Components/ui/Table";
import { formatDate, formatRupiah } from "@/lib/utils";
import type { Paginated } from "@/types";
import { useServerSort } from "@/Hooks/useSort";

type InvoiceRow = {
    id: number;
    invoice_number: string;
    period_start: string;
    period_end: string;
    due_date: string;
    is_prorated: boolean;
    subtotal: number;
    discount: number;
    tax: number;
    total: number;
    amount_paid: number;
    status: string;
    customer: { id: number; customer_code: string; name: string } | null;
    vpn_account: { id: number; name: string; username: string; portal_token: string } | null;
    mitra: { id: number; name: string } | null;
    has_cash_payments: boolean;
};

type Filters = { search: string; status: string; router: string };

type SelectedInvoice = { id: number; invoice_number: string; name: string; remaining: number };

/** Pilihan bertahan saat pindah halaman (komponen dibuat ulang tiap kunjungan GET), dibuang saat pengguna meninggalkan menu Tagihan. */
let persistedSelection: Record<number, SelectedInvoice> = {};

const isPayable = (invoice: InvoiceRow): boolean => invoice.status === "unpaid" || invoice.status === "partial";

/** Jumlah hari periode invoice (inklusif), dasar tarif harian untuk diskon berdasarkan hari. */
const periodDays = (invoice: InvoiceRow): number =>
    Math.max(1, Math.round((Date.parse(invoice.period_end.slice(0, 10)) - Date.parse(invoice.period_start.slice(0, 10))) / 86400000) + 1);

/** Nominal diskon dari input form: persen dihitung dari subtotal, dibulatkan ke rupiah (sama dengan perhitungan di server). */
const discountAmount = (invoice: InvoiceRow, type: string, value: string): number => {
    const number = Number(value) || 0;

    if (type === "percent") {
        return Math.round((invoice.subtotal * number) / 100);
    }

    return type === "days" ? Math.round((invoice.subtotal * number) / periodDays(invoice)) : Math.round(number);
};

/** Sisa tagihan setelah diskon dari form; bila kolom diskon kosong, diskon yang sudah ada pada invoice tidak berubah. */
const remainingAfterDiscount = (invoice: InvoiceRow, type: string, value: string): number =>
    value === "" ? invoice.total - invoice.amount_paid : invoice.subtotal - discountAmount(invoice, type, value) + invoice.tax - invoice.amount_paid;

export default function InvoicesIndex({
    invoices,
    summary,
    routers,
    filters,
}: {
    invoices: Paginated<InvoiceRow>;
    summary: {
        total_count: number;
        total_amount: number;
        unpaid_count: number;
        unpaid_remaining: number;
        paid_count: number;
        paid_amount: number;
    };
    routers: { id: number; name: string }[];
    filters: Filters;
}) {
    const sort = useServerSort();
    const { props } = usePage();
    const canCollect =
        props.auth?.user.permissions.includes("payments.collect") ?? false;
    const [paying, setPaying] = useState<InvoiceRow | null>(null);
    const isOwner = props.auth?.user.roles.includes("Owner") ?? false;
    const [messaging, setMessaging] = useState<InvoiceRow | null>(null);
    const [receipting, setReceipting] = useState<InvoiceRow | null>(null);
    const [voiding, setVoiding] = useState<InvoiceRow | null>(null);
    const form = useForm({ amount: "", method: "cash", channel: "", discount_type: "percent", discount_value: "", discount_reason: "" });
    const bulkForm = useForm({ method: "cash", channel: "", discount_type: "percent", discount_value: "", discount_reason: "" });
    const [selected, setSelected] = useState<Record<number, SelectedInvoice>>(() => persistedSelection);
    const [bulkOpen, setBulkOpen] = useState(false);
    const [selectingAll, setSelectingAll] = useState(false);
    const [selectNotice, setSelectNotice] = useState("");
    const selectedList = Object.values(selected);
    const selectedTotal = selectedList.reduce((sum, item) => sum + item.remaining, 0);
    const payableRows = invoices.data.filter(isPayable);
    const allPageSelected = payableRows.length > 0 && payableRows.every((invoice) => selected[invoice.id]);

    useEffect(() => {
        persistedSelection = selected;
    }, [selected]);

    useEffect(
        () => () => {
            window.setTimeout(() => {
                if (!window.location.pathname.startsWith("/invoices")) {
                    persistedSelection = {};
                }
            }, 0);
        },
        [],
    );

    const toggleSelected = (invoice: InvoiceRow) =>
        setSelected((current) => {
            const next = { ...current };

            if (next[invoice.id]) {
                delete next[invoice.id];
            } else {
                next[invoice.id] = {
                    id: invoice.id,
                    invoice_number: invoice.invoice_number,
                    name: invoice.customer?.name ?? invoice.mitra?.name ?? invoice.vpn_account?.name ?? "-",
                    remaining: invoice.total - invoice.amount_paid,
                };
            }

            return next;
        });

    const togglePage = () =>
        setSelected((current) => {
            const next = { ...current };

            payableRows.forEach((invoice) => {
                if (allPageSelected) {
                    delete next[invoice.id];
                } else {
                    next[invoice.id] = {
                        id: invoice.id,
                        invoice_number: invoice.invoice_number,
                        name: invoice.customer?.name ?? invoice.mitra?.name ?? invoice.vpn_account?.name ?? "-",
                        remaining: invoice.total - invoice.amount_paid,
                    };
                }
            });

            return next;
        });

    const selectAllFiltered = async () => {
        setSelectingAll(true);
        setSelectNotice("");

        try {
            const response = await fetch(`/invoices/payable-ids${window.location.search}`, { headers: { Accept: "application/json" } });
            const result: { items: SelectedInvoice[]; total: number; limit: number } = await response.json();

            setSelected((current) => {
                const next = { ...current };
                result.items.forEach((item) => (next[item.id] = item));

                return next;
            });
            setSelectNotice(
                result.total === 0
                    ? "Tidak ada invoice belum lunas pada filter ini."
                    : result.total > result.limit
                      ? `Hanya ${result.limit} dari ${result.total} invoice yang dipilih (batas satu kali pencatatan). Catat dulu, lalu pilih lagi sisanya.`
                      : `${result.total} invoice pada filter ini dipilih.`,
            );
        } catch {
            setSelectNotice("Gagal mengambil daftar invoice. Coba lagi.");
        } finally {
            setSelectingAll(false);
        }
    };

    const submitBulk = (event: FormEvent) => {
        event.preventDefault();

        bulkForm.transform((data) => ({ ...data, ids: selectedList.map((item) => item.id) }));
        bulkForm.post("/invoices/bulk-payments", {
            preserveScroll: true,
            onSuccess: () => {
                setSelected({});
                setBulkOpen(false);
                setSelectNotice("");
            },
        });
    };

    const applyFilter = (changes: Partial<Filters>) => {
        const next = { ...filters, ...changes };

        router.get(
            "/invoices",
            {
                status: next.status || undefined,
                router: next.router || undefined,
                search: next.search || undefined,
            },
            { preserveState: true, replace: true },
        );
    };

    const openPayment = (invoice: InvoiceRow) => {
        setPaying(invoice);
        form.setData({
            amount: String(invoice.total - invoice.amount_paid),
            method: invoice.vpn_account ? "transfer" : "cash",
            channel: "",
            discount_type: "percent",
            discount_value: "",
            discount_reason: "",
        });
        form.clearErrors();
    };

    /** Ubah kolom diskon sekaligus menyesuaikan nominal diterima ke sisa tagihan baru (masih bisa diubah untuk pembayaran sebagian). */
    const changeDiscount = (invoice: InvoiceRow, changes: Partial<Pick<typeof form.data, "discount_type" | "discount_value">>) => {
        const next = { ...form.data, ...changes };

        form.setData({ ...next, amount: String(Math.max(remainingAfterDiscount(invoice, next.discount_type, next.discount_value), 0)) });
    };

    const submit = (event: FormEvent) => {
        event.preventDefault();

        if (paying) {
            form.post(`/invoices/${paying.id}/payments`, {
                preserveScroll: true,
                onSuccess: () => setPaying(null),
            });
        }
    };

    const isOverdue = (invoice: InvoiceRow) =>
        (invoice.status === "unpaid" || invoice.status === "partial") &&
        new Date(invoice.due_date) < new Date(new Date().toDateString());

    return (
        <>
            <PageHeader
                title="Tagihan & Invoice"
                description="Invoice terbit otomatis setiap hari pukul 00:10 sesuai tanggal tagihan pelanggan, termasuk prorata bulan pertama."
                actions={
                    <div className="grid w-full grid-cols-1 gap-2 min-[480px]:grid-cols-2 sm:flex sm:w-auto sm:shrink-0 sm:flex-nowrap">
                        {invoices.data.length > 0 && (
                            <a
                                href={`/invoices/print?layout=half&${invoices.data.map((invoice) => `ids[]=${invoice.id}`).join("&")}`}
                                target="_blank"
                                rel="noreferrer"
                                className={buttonClass("info", "md") + " w-full justify-center whitespace-nowrap sm:w-auto"}
                                title="Cetak semua invoice di halaman ini, dua per lembar A4"
                            >
                                <Printer className="size-4" /> Cetak halaman ini<span className="hidden xl:inline"> (2 per A4)</span>
                            </a>
                        )}
                        {canCollect && (
                            <Button
                                variant="add"
                                className="w-full justify-center whitespace-nowrap sm:w-auto"
                                onClick={() =>
                                    router.post(
                                        "/invoices/generate",
                                        {},
                                        { preserveScroll: true },
                                    )
                                }
                            >
                                <RefreshCw className="size-4" /> Generate sekarang
                            </Button>
                        )}
                    </div>
                }
            />

            <div className="mb-4 grid gap-4 sm:grid-cols-3">
                <StatCard tone="blue" label="Total tagihan" value={formatRupiah(summary.total_amount)} hint={`${summary.total_count.toLocaleString("id-ID")} invoice`} icon={<FileText className="size-4" />} />
                <StatCard tone="amber" label="Belum dibayar" value={formatRupiah(summary.unpaid_remaining)} hint={`${summary.unpaid_count.toLocaleString("id-ID")} invoice`} icon={<Hourglass className="size-4" />} />
                <StatCard tone="green" label="Sudah dibayar" value={formatRupiah(summary.paid_amount)} hint={`${summary.paid_count.toLocaleString("id-ID")} invoice lunas`} icon={<CircleCheck className="size-4" />} />
            </div>

            <Card>
                <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:flex-wrap sm:items-center">
                    <SearchInput
                        value={filters.search}
                        placeholder="Cari no. invoice, nama pelanggan/mitra, atau kode..."
                        extra={{ status: filters.status || undefined, router: filters.router || undefined }}
                    />
                    <Select
                        className="sm:w-44"
                        value={filters.status}
                        onChange={(event) => applyFilter({ status: event.target.value })}
                        aria-label="Filter status"
                    >
                        <option value="">Semua status</option>
                        <option value="unpaid">Belum bayar</option>
                        <option value="partial">Sebagian</option>
                        <option value="paid">Lunas</option>
                        <option value="cancelled">Batal</option>
                    </Select>
                    <Select
                        className="sm:w-52"
                        value={filters.router}
                        onChange={(event) => applyFilter({ router: event.target.value })}
                        aria-label="Filter router"
                    >
                        <option value="">Semua router</option>
                        {routers.map((item) => (
                            <option key={item.id} value={item.id}>
                                {item.name}
                            </option>
                        ))}
                    </Select>
                </div>
                {canCollect && (
                    <div className="flex flex-col gap-2 border-b bg-muted/30 px-4 py-3 text-sm sm:flex-row sm:flex-wrap sm:items-center">
                        <div className="num flex-1">
                            {selectedList.length > 0 ? (
                                <>
                                    <span className="font-semibold">{selectedList.length} invoice dipilih</span>
                                    <span className="text-muted-foreground"> · sisa tagihan {formatRupiah(selectedTotal)}</span>
                                </>
                            ) : (
                                <span className="text-muted-foreground">Centang invoice (bisa lintas halaman) untuk mencatat pembayaran sekaligus.</span>
                            )}
                            {selectNotice && <div className="mt-0.5 text-xs text-muted-foreground">{selectNotice}</div>}
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <Button variant="info" onClick={selectAllFiltered} disabled={selectingAll}>
                                <ListChecks className="size-4" /> {selectingAll ? "Memuat..." : "Pilih semua hasil filter"}
                            </Button>
                            {selectedList.length > 0 && (
                                <>
                                    <Button
                                        variant="close"
                                        onClick={() => {
                                            setSelected({});
                                            setSelectNotice("");
                                        }}
                                    >
                                        Kosongkan
                                    </Button>
                                    <Button
                                        variant="success"
                                        onClick={() => {
                                            bulkForm.clearErrors();
                                            setBulkOpen(true);
                                        }}
                                    >
                                        <Banknote className="size-4" /> Catat pembayaran ({selectedList.length})
                                    </Button>
                                </>
                            )}
                        </div>
                    </div>
                )}
                {invoices.data.length === 0 ? (
                    <EmptyState
                        title="Belum ada invoice"
                        description="Invoice muncul setelah generator harian berjalan untuk pelanggan aktif."
                    />
                ) : (
                    <TableWrap>
                        <Table>
                            <thead>
                                <tr>
                                    {canCollect && (
                                        <Th className="w-10">
                                            <input
                                                type="checkbox"
                                                checked={allPageSelected}
                                                disabled={payableRows.length === 0}
                                                onChange={togglePage}
                                                aria-label="Pilih semua invoice belum lunas di halaman ini"
                                                className="size-4 rounded border-input accent-[var(--primary)]"
                                            />
                                        </Th>
                                    )}
                                    <SortTh column="invoice_number" state={sort}>No. invoice</SortTh>
                                    <SortTh column="customer_code" state={sort}>ID pelanggan</SortTh>
                                    <SortTh column="customer" state={sort}>Pelanggan</SortTh>
                                    <SortTh column="period" state={sort}>Periode</SortTh>
                                    <SortTh column="due_date" state={sort}>Jatuh tempo</SortTh>
                                    <SortTh column="total" state={sort} className="text-right">Total</SortTh>
                                    <SortTh column="remaining" state={sort} className="text-right">Sisa</SortTh>
                                    <SortTh column="status" state={sort}>Status</SortTh>
                                    <Th className="text-right">Aksi</Th>
                                </tr>
                            </thead>
                            <tbody>
                                {invoices.data.map((invoice) => (
                                    <tr
                                        key={invoice.id}
                                        className="hover:bg-muted/40"
                                    >
                                        {canCollect && (
                                            <Td className="text-center">
                                                {isPayable(invoice) && (
                                                    <input
                                                        type="checkbox"
                                                        checked={Boolean(selected[invoice.id])}
                                                        onChange={() => toggleSelected(invoice)}
                                                        aria-label={`Pilih ${invoice.invoice_number}`}
                                                        className="size-4 rounded border-input accent-[var(--primary)]"
                                                    />
                                                )}
                                            </Td>
                                        )}
                                        <Td className="num font-medium whitespace-nowrap">
                                            {invoice.invoice_number}
                                            {invoice.is_prorated && (
                                                <Badge
                                                    tone="blue"
                                                    className="ml-2"
                                                >
                                                    Prorata
                                                </Badge>
                                            )}
                                        </Td>
                                        <Td className="num whitespace-nowrap text-muted-foreground">
                                            {invoice.customer ? (
                                                invoice.customer.customer_code
                                            ) : invoice.mitra ? (
                                                <Badge tone="blue">Mitra</Badge>
                                            ) : (
                                                <Badge tone="blue">VPN</Badge>
                                            )}
                                        </Td>
                                        <Td className="whitespace-nowrap">
                                            {invoice.customer ? (
                                                invoice.customer.name
                                            ) : invoice.mitra ? (
                                                <>
                                                    {invoice.mitra.name}
                                                    <span className="ml-1.5 text-xs text-muted-foreground">Biaya akses mitra</span>
                                                </>
                                            ) : (
                                                <>
                                                    {invoice.vpn_account?.name}
                                                    <span className="num ml-1.5 text-xs text-muted-foreground">
                                                        {invoice.vpn_account?.username}
                                                    </span>
                                                </>
                                            )}
                                        </Td>
                                        <Td className="whitespace-nowrap text-muted-foreground">
                                            {formatDate(invoice.period_start)} –{" "}
                                            {formatDate(invoice.period_end)}
                                        </Td>
                                        <Td className="whitespace-nowrap">
                                            {formatDate(invoice.due_date)}
                                            {isOverdue(invoice) && (
                                                <Badge
                                                    tone="red"
                                                    className="ml-2"
                                                >
                                                    Lewat
                                                </Badge>
                                            )}
                                        </Td>
                                        <Td className="num text-right whitespace-nowrap">
                                            {formatRupiah(invoice.total)}
                                        </Td>
                                        <Td className="num text-right font-medium whitespace-nowrap">
                                            {formatRupiah(
                                                invoice.total -
                                                    invoice.amount_paid,
                                            )}
                                        </Td>
                                        <Td className="text-center whitespace-nowrap">
                                            <StatusBadge
                                                status={invoice.status}
                                            />
                                        </Td>
                                        <Td className="whitespace-nowrap">
                                            <div className="flex justify-end gap-1">
                                                <a href={`/invoices/${invoice.id}/print`} target="_blank" rel="noreferrer" className={buttonClass("info", "icon")} aria-label="Cetak invoice" title="Cetak invoice">
                                                    <Printer className="size-4" />
                                                </a>
                                                {canCollect &&
                                                    (invoice.status ===
                                                        "unpaid" ||
                                                        invoice.status ===
                                                            "partial") && (
                                                        <Button
                                                            variant="success"
                                                            size="icon"
                                                            onClick={() =>
                                                                openPayment(
                                                                    invoice,
                                                                )
                                                            }
                                                            aria-label="Catat pembayaran"
                                                            title="Catat pembayaran tunai atau transfer"
                                                        >
                                                            <Banknote className="size-4" />
                                                        </Button>
                                                    )}
                                                {canCollect && invoice.customer && (invoice.status === "unpaid" || invoice.status === "partial") && (
                                                    <Button variant="success" size="icon" onClick={() => setMessaging(invoice)} aria-label="Kirim WhatsApp" title="Kirim tagihan lewat WhatsApp">
                                                        <MessageCircle className="size-4" />
                                                    </Button>
                                                )}
                                                {canCollect && invoice.customer && invoice.amount_paid > 0 && (
                                                    <Button variant="success" size="icon" onClick={() => setReceipting(invoice)} aria-label="Kirim bukti bayar" title="Kirim bukti bayar lewat WhatsApp">
                                                        <Receipt className="size-4" />
                                                    </Button>
                                                )}
                                                {canCollect &&
                                                    invoice.customer &&
                                                    (invoice.status === "unpaid" ||
                                                        invoice.status === "cancelled") &&
                                                    invoice.amount_paid === 0 && (
                                                        <ConfirmDelete
                                                            url={`/invoices/${invoice.id}`}
                                                            title={`Hapus invoice ${invoice.invoice_number}?`}
                                                            description="Invoice dihapus permanen (jejaknya tetap ada di Audit Log) dan periodenya bisa ditagih lagi. Bila pelanggan terisolir karena invoice ini, layanannya dibuka kembali selama tidak ada tunggakan lain. Invoice yang sudah ada pembayarannya tidak bisa dihapus."
                                                        />
                                                    )}
                                                {isOwner && invoice.has_cash_payments && (
                                                    <Button variant="remove" size="icon" onClick={() => setVoiding(invoice)} aria-label="Batalkan pembayaran" title="Batalkan pembayaran">
                                                        <Undo2 className="size-4" />
                                                    </Button>
                                                )}
                                                {(invoice.customer || invoice.vpn_account) && (
                                                <a
                                                    href={invoice.customer ? `/isolir/${invoice.customer.customer_code}` : `/layanan-vpn/${invoice.vpn_account?.portal_token}`}
                                                    target="_blank"
                                                    rel="noreferrer"
                                                    className={buttonClass(
                                                        "info",
                                                        "icon",
                                                    )}
                                                    aria-label="Buka halaman pembayaran pelanggan"
                                                    title="Halaman pembayaran pelanggan"
                                                >
                                                    <ExternalLink className="size-4" />
                                                </a>
                                                )}
                                            </div>
                                        </Td>
                                    </tr>
                                ))}
                            </tbody>
                        </Table>
                    </TableWrap>
                )}
                <Pagination meta={invoices} />
            </Card>

            <PaymentReceiptWhatsappModal invoice={receipting} onClose={() => setReceipting(null)} />

            <VoidPaymentModal invoice={voiding} onClose={() => setVoiding(null)} />

            <ManualWhatsappModal
                customer={messaging?.customer ? { id: messaging.customer.id, name: messaging.customer.name } : null}
                invoiceId={messaging?.id ?? null}
                onClose={() => setMessaging(null)}
            />

            <Modal
                open={bulkOpen}
                onClose={() => setBulkOpen(false)}
                title="Catat Pembayaran Massal"
                description={`${selectedList.length} invoice · total ${formatRupiah(selectedTotal)}`}
                footer={
                    <>
                        <Button variant="close" onClick={() => setBulkOpen(false)}>
                            Batal
                        </Button>
                        <Button type="submit" form="bulk-cash-form" disabled={bulkForm.processing || selectedList.length === 0}>
                            {bulkForm.processing ? "Menyimpan..." : `Lunasi ${selectedList.length} invoice`}
                        </Button>
                    </>
                }
            >
                <form id="bulk-cash-form" onSubmit={submitBulk} className="space-y-4">
                    <div className="max-h-52 divide-y overflow-y-auto rounded-lg border text-sm">
                        {selectedList.map((item) => (
                            <div key={item.id} className="flex items-center gap-2 px-3 py-1.5">
                                <div className="min-w-0 flex-1">
                                    <div className="truncate">{item.name}</div>
                                    <div className="num text-xs text-muted-foreground">{item.invoice_number}</div>
                                </div>
                                <div className="num whitespace-nowrap">{formatRupiah(item.remaining)}</div>
                                <button
                                    type="button"
                                    className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
                                    aria-label={`Keluarkan ${item.invoice_number} dari pilihan`}
                                    onClick={() =>
                                        setSelected((current) => {
                                            const next = { ...current };
                                            delete next[item.id];

                                            return next;
                                        })
                                    }
                                >
                                    <X className="size-4" />
                                </button>
                            </div>
                        ))}
                    </div>
                    <Field
                        label="Metode"
                        error={bulkForm.errors.method}
                        hint="Setiap invoice dilunasi penuh sebesar sisa tagihannya. Invoice yang ternyata sudah lunas atau dibatalkan dilewati."
                    >
                        <Select value={bulkForm.data.method} onChange={(event) => bulkForm.setData("method", event.target.value)}>
                            <option value="cash">Tunai (kasir)</option>
                            <option value="transfer">Transfer bank</option>
                        </Select>
                    </Field>
                    {bulkForm.data.method === "transfer" && (
                        <Field label="Bank / catatan transfer" error={bulkForm.errors.channel} hint="Opsional, dipakai untuk semua invoice terpilih.">
                            <Input value={bulkForm.data.channel} maxLength={50} onChange={(event) => bulkForm.setData("channel", event.target.value)} />
                        </Field>
                    )}
                    <div className="space-y-3 rounded-lg border p-3">
                        <div className="text-xs font-medium text-muted-foreground">Diskon (opsional)</div>
                        <div className="grid grid-cols-2 gap-3">
                            <Select value={bulkForm.data.discount_type} onChange={(event) => bulkForm.setData("discount_type", event.target.value)} aria-label="Jenis potongan">
                                <option value="percent">Persen (%)</option>
                                <option value="amount">Nominal (Rp)</option>
                                <option value="days">Hari tidak terpakai</option>
                            </Select>
                            <Input
                                type="number"
                                min={0}
                                step={bulkForm.data.discount_type === "percent" ? "0.01" : "1"}
                                max={bulkForm.data.discount_type === "percent" ? 99.99 : bulkForm.data.discount_type === "days" ? 366 : undefined}
                                value={bulkForm.data.discount_value}
                                placeholder={bulkForm.data.discount_type === "percent" ? "mis. 10" : bulkForm.data.discount_type === "days" ? "mis. 3 (hari)" : "mis. 20000"}
                                onChange={(event) => bulkForm.setData("discount_value", event.target.value)}
                                aria-label="Besar diskon"
                            />
                        </div>
                        {bulkForm.errors.discount_value && <p className="text-xs text-destructive">{bulkForm.errors.discount_value}</p>}
                        {bulkForm.data.discount_value !== "" && (
                            <Input
                                value={bulkForm.data.discount_reason}
                                maxLength={150}
                                placeholder="Alasan diskon (opsional, tercatat di Audit Log)"
                                onChange={(event) => bulkForm.setData("discount_reason", event.target.value)}
                            />
                        )}
                        <p className="text-xs text-muted-foreground">
                            Diskon yang sama (untuk hari: dihitung dari tarif harian tiap invoice) dipotong dari tiap invoice terpilih sebelum dilunasi dan menggantikan diskon sebelumnya. Daftar di atas menampilkan sisa tagihan
                            sebelum diskon. Invoice yang diskonnya melebihi sisa tagihan dilewati, tidak dibayar.
                        </p>
                    </div>
                    {(bulkForm.errors as Record<string, string>).ids && <p className="text-xs text-destructive">{(bulkForm.errors as Record<string, string>).ids}</p>}
                </form>
            </Modal>

            <Modal
                open={paying !== null}
                onClose={() => setPaying(null)}
                title="Catat Pembayaran"
                description={
                    paying
                        ? `${paying.invoice_number} · ${paying.customer?.name ?? paying.vpn_account?.name ?? paying.mitra?.name}`
                        : undefined
                }
                footer={
                    <>
                        <Button
                            variant="close"
                            onClick={() => setPaying(null)}
                        >
                            Batal
                        </Button>
                        <Button
                            type="submit"
                            form="cash-form"
                            disabled={form.processing}
                        >
                            {form.processing
                                ? "Menyimpan..."
                                : "Catat pembayaran"}
                        </Button>
                    </>
                }
            >
                {paying && (
                    <form
                        id="cash-form"
                        onSubmit={submit}
                        className="space-y-4"
                    >
                        <div className="num grid grid-cols-2 gap-3 rounded-lg bg-muted/50 p-3 text-sm">
                            <div>
                                <div className="text-xs text-muted-foreground">
                                    Total
                                </div>
                                {formatRupiah(paying.total)}
                            </div>
                            <div>
                                <div className="text-xs text-muted-foreground">
                                    Sisa tagihan
                                </div>
                                <span className="font-semibold">
                                    {formatRupiah(
                                        paying.total - paying.amount_paid,
                                    )}
                                </span>
                            </div>
                        </div>
                        <Field
                            label="Metode"
                            error={form.errors.method}
                            hint={
                                form.data.method === "transfer"
                                    ? "Pemilik sudah mentransfer ke rekening Anda. Pastikan dana sudah masuk sebelum mencatat."
                                    : "Uang diterima langsung di kasir."
                            }
                        >
                            <Select
                                value={form.data.method}
                                onChange={(event) =>
                                    form.setData("method", event.target.value)
                                }
                            >
                                <option value="cash">Tunai (kasir)</option>
                                <option value="transfer">Transfer bank</option>
                            </Select>
                        </Field>
                        {form.data.method === "transfer" && (
                            <Field
                                label="Bank / catatan transfer"
                                error={form.errors.channel}
                                hint="Opsional, mis. BCA a.n. Budi, atau nomor referensi."
                            >
                                <Input
                                    value={form.data.channel}
                                    maxLength={50}
                                    onChange={(event) =>
                                        form.setData("channel", event.target.value)
                                    }
                                />
                            </Field>
                        )}
                        <div className="space-y-3 rounded-lg border p-3">
                            <div className="text-xs font-medium text-muted-foreground">
                                Diskon (opsional){paying.discount > 0 && ` · diskon saat ini ${formatRupiah(paying.discount)}`}
                            </div>
                            <div className="grid grid-cols-2 gap-3">
                                <Select
                                    value={form.data.discount_type}
                                    onChange={(event) => changeDiscount(paying, { discount_type: event.target.value })}
                                    aria-label="Jenis potongan"
                                >
                                    <option value="percent">Persen (%)</option>
                                    <option value="amount">Nominal (Rp)</option>
                                <option value="days">Hari tidak terpakai</option>
                                </Select>
                                <Input
                                    type="number"
                                    min={0}
                                    step={form.data.discount_type === "percent" ? "0.01" : "1"}
                                    max={form.data.discount_type === "percent" ? 99.99 : form.data.discount_type === "days" ? 366 : undefined}
                                    value={form.data.discount_value}
                                    placeholder={form.data.discount_type === "percent" ? "mis. 10" : form.data.discount_type === "days" ? "mis. 3 (hari)" : "mis. 20000"}
                                    onChange={(event) => changeDiscount(paying, { discount_value: event.target.value })}
                                    aria-label="Besar diskon"
                                />
                            </div>
                            {form.errors.discount_value && <p className="text-xs text-destructive">{form.errors.discount_value}</p>}
                            {form.data.discount_value !== "" && (
                                <>
                                    <Input
                                        value={form.data.discount_reason}
                                        maxLength={150}
                                        placeholder="Alasan diskon (opsional, tercatat di Audit Log)"
                                        onChange={(event) => form.setData("discount_reason", event.target.value)}
                                    />
                                    <div className="num text-xs text-muted-foreground">
                                        Diskon − {formatRupiah(discountAmount(paying, form.data.discount_type, form.data.discount_value))} · sisa tagihan baru{" "}
                                        <span className="font-semibold text-foreground">
                                            {formatRupiah(remainingAfterDiscount(paying, form.data.discount_type, form.data.discount_value))}
                                        </span>
                                    </div>
                                </>
                            )}
                            {form.data.discount_type === "days" && (
                                <p className="num text-xs text-muted-foreground">
                                    Tarif harian {formatRupiah(Math.round(paying.subtotal / periodDays(paying)))} ({formatRupiah(paying.subtotal)} ÷ {periodDays(paying)} hari periode).
                                </p>
                            )}
                            <p className="text-xs text-muted-foreground">Diskon menggantikan diskon sebelumnya; isi 0 untuk menghapusnya. Kosongkan bila tidak ada diskon.</p>
                        </div>
                        <Field
                            label="Nominal diterima (Rp)"
                            error={form.errors.amount}
                            hint="Boleh sebagian; layanan terisolir dibuka otomatis bila tidak ada tunggakan lewat tempo."
                        >
                            <Input
                                type="number"
                                min={1}
                                max={remainingAfterDiscount(paying, form.data.discount_type, form.data.discount_value)}
                                value={form.data.amount}
                                onChange={(event) =>
                                    form.setData("amount", event.target.value)
                                }
                                autoFocus
                                required
                            />
                        </Field>
                    </form>
                )}
            </Modal>
        </>
    );
}
