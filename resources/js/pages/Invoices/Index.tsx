import { router, useForm, usePage } from "@inertiajs/react";
import { Banknote, ExternalLink, MessageCircle, Printer, RefreshCw, Undo2 } from "lucide-react";
import { type FormEvent, useState } from "react";

import { ConfirmDelete } from "@/Components/ConfirmDelete";
import { ManualWhatsappModal } from "@/Components/ManualWhatsappModal";
import { VoidPaymentModal } from "@/Components/VoidPaymentModal";
import { PageHeader } from "@/Components/PageHeader";
import { SearchInput } from "@/Components/SearchInput";
import { Badge, StatusBadge } from "@/Components/ui/Badge";
import { Button, buttonClass } from "@/Components/ui/Button";
import { Card } from "@/Components/ui/Card";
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
    total: number;
    amount_paid: number;
    status: string;
    customer: { id: number; customer_code: string; name: string } | null;
    vpn_account: { id: number; name: string; username: string; portal_token: string } | null;
    mitra: { id: number; name: string } | null;
    has_cash_payments: boolean;
};

type Filters = { search: string; status: string };

export default function InvoicesIndex({
    invoices,
    filters,
}: {
    invoices: Paginated<InvoiceRow>;
    filters: Filters;
}) {
    const sort = useServerSort();
    const { props } = usePage();
    const canCollect =
        props.auth?.user.permissions.includes("payments.collect") ?? false;
    const [paying, setPaying] = useState<InvoiceRow | null>(null);
    const isOwner = props.auth?.user.roles.includes("Owner") ?? false;
    const [messaging, setMessaging] = useState<InvoiceRow | null>(null);
    const [voiding, setVoiding] = useState<InvoiceRow | null>(null);
    const form = useForm({ amount: "", method: "cash", channel: "" });

    const applyFilter = (status: string) =>
        router.get(
            "/invoices",
            {
                status: status || undefined,
                search: filters.search || undefined,
            },
            { preserveState: true, replace: true },
        );

    const openPayment = (invoice: InvoiceRow) => {
        setPaying(invoice);
        form.setData({
            amount: String(invoice.total - invoice.amount_paid),
            method: invoice.vpn_account ? "transfer" : "cash",
            channel: "",
        });
        form.clearErrors();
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
                    <div className="flex flex-wrap gap-2">
                        {invoices.data.length > 0 && (
                            <a
                                href={`/invoices/print?layout=half&${invoices.data.map((invoice) => `ids[]=${invoice.id}`).join("&")}`}
                                target="_blank"
                                rel="noreferrer"
                                className={buttonClass("info", "md")}
                                title="Cetak semua invoice di halaman ini, dua per lembar A4"
                            >
                                <Printer className="size-4" /> Cetak halaman ini (2 per A4)
                            </a>
                        )}
                        {canCollect && (
                            <Button
                                variant="add"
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

            <Card>
                <div className="flex flex-col gap-3 border-b p-4 sm:flex-row sm:items-center">
                    <SearchInput
                        value={filters.search}
                        placeholder="Cari no. invoice, nama pelanggan/mitra, atau kode..."
                        extra={{ status: filters.status || undefined }}
                    />
                    <Select
                        className="sm:w-44"
                        value={filters.status}
                        onChange={(event) => applyFilter(event.target.value)}
                        aria-label="Filter status"
                    >
                        <option value="">Semua status</option>
                        <option value="unpaid">Belum bayar</option>
                        <option value="partial">Sebagian</option>
                        <option value="paid">Lunas</option>
                        <option value="cancelled">Batal</option>
                    </Select>
                </div>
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

            <VoidPaymentModal invoice={voiding} onClose={() => setVoiding(null)} />

            <ManualWhatsappModal
                customer={messaging?.customer ? { id: messaging.customer.id, name: messaging.customer.name } : null}
                invoiceId={messaging?.id ?? null}
                onClose={() => setMessaging(null)}
            />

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
                        <Field
                            label="Nominal diterima (Rp)"
                            error={form.errors.amount}
                            hint="Boleh sebagian; layanan terisolir dibuka otomatis bila tidak ada tunggakan lewat tempo."
                        >
                            <Input
                                type="number"
                                min={1}
                                max={paying.total - paying.amount_paid}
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
