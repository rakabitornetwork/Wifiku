import { Head, router } from '@inertiajs/react';
import { Printer } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useSyncExternalStore } from 'react';

import { BrandLogo, useBrand } from '@/Components/BrandLogo';
import { DirectPrintBar } from '@/Components/DirectPrintBar';
import { qrModules } from '@/lib/qrModules';
import { invoiceReceipt, type InvoiceStatus, invoiceStatusLabels, receiptMethodLabels } from '@/lib/thermalReceipts';
import { formatDate, formatRupiah } from '@/lib/utils';

type Doc = {
    invoice: {
        id: number;
        invoice_number: string;
        period_start: string;
        period_end: string;
        issue_date: string;
        due_date: string;
        is_prorated: boolean;
        prorata_days: number | null;
        period_days: number | null;
        subtotal: number;
        discount: number;
        tax: number;
        total: number;
        amount_paid: number;
        status: InvoiceStatus;
        paid_at: string | null;
        notes: string | null;
        items: { description: string; quantity: number; unit_price: number; amount: number }[];
        payments: { method: string; channel: string | null; amount: number; paid_at: string | null }[];
    };
    billTo: { name: string; code: string | null; phone: string | null; address: string | null; package: string | null };
    payUrl: string | null;
};

type Company = {
    name: string;
    tagline: string | null;
    address: string | null;
    whatsapp: string | null;
    email: string | null;
    bank_accounts: { bank: string; number: string; holder: string | null }[];
};

type Layout = 'full' | 'half' | 'thermal58' | 'thermal80';

const layouts: { value: Layout; label: string }[] = [
    { value: 'full', label: '1 per A4' },
    { value: 'half', label: '2 per A4' },
    { value: 'thermal58', label: '58mm' },
    { value: 'thermal80', label: '80mm' },
];

const INK = '#1e293b';
const ACCENT = '#2f7de1';
const MUTED = '#64748b';
const FONT = "'Plus Jakarta Sans', Inter, system-ui, sans-serif";

/** Layout setengah halaman memuat paling banyak sekian baris item; sisanya diringkas dalam satu baris. */
const HALF_MAX_ITEMS = 4;

const statusStamp: Record<InvoiceStatus, { label: string; color: string }> = {
    paid: { label: invoiceStatusLabels.paid, color: '#2a9a70' },
    partial: { label: invoiceStatusLabels.partial, color: '#c58a22' },
    unpaid: { label: invoiceStatusLabels.unpaid, color: '#d8564f' },
    cancelled: { label: invoiceStatusLabels.cancelled, color: '#64748b' },
};

function readLayout(): Layout {
    const value = new URLSearchParams(window.location.search).get('layout');

    return layouts.find((item) => item.value === value)?.value ?? 'full';
}

/** Lebar lembar A4 (210mm) dalam piksel CSS. */
const SHEET_WIDTH_PX = (210 / 25.4) * 96;

/**
 * Skala pratinjau di layar: lembar selalu disusun selebar A4 lalu diperkecil utuh agar muat di HP,
 * sehingga tata letaknya sama persis dengan hasil cetak.
 */
function useSheetScale(): number {
    return useSyncExternalStore(
        (onChange) => {
            window.addEventListener('resize', onChange);

            return () => window.removeEventListener('resize', onChange);
        },
        () => Math.min(1, (document.documentElement.clientWidth - 16) / SHEET_WIDTH_PX),
    );
}

function Meta({ label, value, strong = false, small = false }: { label: string; value: string; strong?: boolean; small?: boolean }) {
    return (
        <div>
            <div style={{ color: MUTED }} className={`${small ? 'text-[6.5pt]' : 'text-[7.5pt]'} font-semibold tracking-[0.12em] uppercase`}>
                {label}
            </div>
            <div className={`num mt-0.5 ${small ? 'text-[8.5pt]' : 'text-[10pt]'} ${strong ? 'font-bold' : 'font-medium'}`}>{value}</div>
        </div>
    );
}

/** Desain penuh: satu invoice per lembar A4. */
function FullInvoice({ doc, company }: { doc: Doc; company: Company }) {
    const brand = useBrand();
    const { invoice, billTo, payUrl } = doc;
    const stamp = statusStamp[invoice.status];
    const remaining = Math.max(0, invoice.total - invoice.amount_paid);
    const settled = invoice.status === 'paid';
    const showPay = payUrl !== null && (invoice.status === 'unpaid' || invoice.status === 'partial');
    const contact = [company.whatsapp ? `WhatsApp ${company.whatsapp}` : null, company.email].filter(Boolean).join('  ·  ');

    return (
        <div
            className="sheet relative mx-auto flex min-h-[297mm] w-[210mm] flex-col overflow-hidden bg-white shadow-xl"
            style={{ printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact', fontFamily: FONT, color: INK }}
        >
            <div className="h-[5mm]" style={{ background: `linear-gradient(90deg, #a5e3fb 0%, #6cc4f7 50%, #4a9af0 100%)` }} />

            {(settled || invoice.status === 'cancelled') && (
                <div
                    className="pointer-events-none absolute top-[118mm] right-[14mm] -rotate-12 rounded-md border-[1.2mm] px-6 py-2 text-[34pt] font-extrabold tracking-[0.2em] opacity-[0.12] select-none"
                    style={{ color: stamp.color, borderColor: stamp.color }}
                >
                    {stamp.label}
                </div>
            )}

            <div className="flex flex-1 flex-col px-[16mm] pt-[11mm] pb-[10mm]">
                <header className="flex items-start justify-between gap-6">
                    <div className="flex min-w-0 items-center gap-3">
                        <BrandLogo size="lg" />
                        <div className="min-w-0">
                            <div className="text-[15pt] leading-tight font-extrabold">{company.name || brand.name}</div>
                            {company.tagline && (
                                <div style={{ color: MUTED }} className="text-[8.5pt]">
                                    {company.tagline}
                                </div>
                            )}
                            {company.address && (
                                <div style={{ color: MUTED }} className="mt-0.5 max-w-[82mm] text-[8pt] leading-snug">
                                    {company.address}
                                </div>
                            )}
                        </div>
                    </div>
                    <div className="text-right">
                        <div className="text-[26pt] leading-none font-extrabold tracking-[0.14em]" style={{ color: ACCENT }}>
                            INVOICE
                        </div>
                        <div className="num mt-1.5 text-[11pt] font-bold">{invoice.invoice_number}</div>
                        <div
                            className="mt-2 inline-block rounded-full px-3 py-1 text-[8pt] font-bold tracking-[0.12em]"
                            style={{ color: stamp.color, background: `${stamp.color}1a`, border: `0.3mm solid ${stamp.color}55` }}
                        >
                            {stamp.label}
                        </div>
                    </div>
                </header>

                <section className="mt-8 grid grid-cols-[1.3fr_1fr] gap-8 rounded-xl border border-slate-200 p-5" style={{ background: 'linear-gradient(135deg,#eef7ff 0%,#f8fafc 100%)' }}>
                    <div>
                        <div style={{ color: ACCENT }} className="text-[7.5pt] font-bold tracking-[0.14em] uppercase">
                            Ditagihkan kepada
                        </div>
                        <div className="mt-1.5 text-[13pt] leading-tight font-bold">{billTo.name}</div>
                        {billTo.code && (
                            <div className="num text-[9pt]" style={{ color: MUTED }}>
                                ID {billTo.code}
                            </div>
                        )}
                        {billTo.address && <div className="mt-1 text-[9pt] leading-snug">{billTo.address}</div>}
                        {billTo.phone && <div className="num mt-0.5 text-[9pt]">{billTo.phone}</div>}
                        {billTo.package && <div className="mt-2 inline-block rounded bg-white px-2 py-0.5 text-[8pt] font-semibold ring-1 ring-slate-200">{billTo.package}</div>}
                    </div>
                    <div className="grid grid-cols-2 content-start gap-x-4 gap-y-3">
                        <Meta label="Tanggal terbit" value={formatDate(invoice.issue_date)} />
                        <Meta label="Jatuh tempo" value={formatDate(invoice.due_date)} strong />
                        <div className="col-span-2">
                            <Meta label="Periode layanan" value={`${formatDate(invoice.period_start)} – ${formatDate(invoice.period_end)}`} />
                        </div>
                    </div>
                </section>

                <table className="mt-7 w-full border-collapse text-[9.5pt]">
                    <thead>
                        <tr style={{ background: 'linear-gradient(90deg,#4cb6f5,#3f8cee)', color: '#fff' }}>
                            <th className="rounded-l-md px-3 py-2 text-left text-[8pt] font-semibold tracking-[0.1em] uppercase">Deskripsi</th>
                            <th className="w-[16mm] px-3 py-2 text-center text-[8pt] font-semibold tracking-[0.1em] uppercase">Qty</th>
                            <th className="w-[34mm] px-3 py-2 text-right text-[8pt] font-semibold tracking-[0.1em] uppercase">Harga</th>
                            <th className="w-[36mm] rounded-r-md px-3 py-2 text-right text-[8pt] font-semibold tracking-[0.1em] uppercase">Jumlah</th>
                        </tr>
                    </thead>
                    <tbody>
                        {invoice.items.map((item, index) => (
                            <tr key={index} className="border-b border-slate-200 align-top" style={{ background: index % 2 === 1 ? '#f8fafc' : undefined }}>
                                <td className="px-3 py-2.5 leading-snug">{item.description}</td>
                                <td className="num px-3 py-2.5 text-center">{item.quantity}</td>
                                <td className="num px-3 py-2.5 text-right">{formatRupiah(item.unit_price)}</td>
                                <td className="num px-3 py-2.5 text-right font-semibold">{formatRupiah(item.amount)}</td>
                            </tr>
                        ))}
                        {invoice.items.length === 0 && (
                            <tr>
                                <td colSpan={4} className="px-3 py-4 text-center" style={{ color: MUTED }}>
                                    Tidak ada rincian item.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>

                {invoice.is_prorated && invoice.prorata_days !== null && invoice.period_days !== null && (
                    <p className="mt-2 text-[8pt]" style={{ color: MUTED }}>
                        Tagihan prorata: {invoice.prorata_days} dari {invoice.period_days} hari pada periode ini.
                    </p>
                )}

                <div className="mt-5 flex items-start justify-between gap-8">
                    <div className="max-w-[88mm] flex-1">
                        {invoice.payments.length > 0 && (
                            <div>
                                <div style={{ color: ACCENT }} className="text-[7.5pt] font-bold tracking-[0.14em] uppercase">
                                    Riwayat pembayaran
                                </div>
                                <ul className="mt-1.5 space-y-1 text-[8.5pt]">
                                    {invoice.payments.map((payment, index) => (
                                        <li key={index} className="flex justify-between gap-3 border-b border-dashed border-slate-200 pb-1">
                                            <span>
                                                {formatDate(payment.paid_at)} · {receiptMethodLabels[payment.method] ?? payment.method}
                                                {payment.channel ? ` (${payment.channel})` : ''}
                                            </span>
                                            <span className="num font-semibold">{formatRupiah(payment.amount)}</span>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        )}
                        {invoice.notes && (
                            <div className="mt-4">
                                <div style={{ color: ACCENT }} className="text-[7.5pt] font-bold tracking-[0.14em] uppercase">
                                    Catatan
                                </div>
                                <p className="mt-1 text-[8.5pt] leading-snug whitespace-pre-line">{invoice.notes}</p>
                            </div>
                        )}
                    </div>

                    <div className="w-[78mm] text-[9.5pt]">
                        <div className="flex justify-between py-1">
                            <span style={{ color: MUTED }}>Subtotal</span>
                            <span className="num">{formatRupiah(invoice.subtotal)}</span>
                        </div>
                        {invoice.discount > 0 && (
                            <div className="flex justify-between py-1">
                                <span style={{ color: MUTED }}>Diskon</span>
                                <span className="num">− {formatRupiah(invoice.discount)}</span>
                            </div>
                        )}
                        {invoice.tax > 0 && (
                            <div className="flex justify-between py-1">
                                <span style={{ color: MUTED }}>Pajak</span>
                                <span className="num">{formatRupiah(invoice.tax)}</span>
                            </div>
                        )}
                        <div className="mt-1 flex justify-between border-t border-slate-300 py-1.5 font-bold">
                            <span>Total tagihan</span>
                            <span className="num">{formatRupiah(invoice.total)}</span>
                        </div>
                        {invoice.amount_paid > 0 && (
                            <div className="flex justify-between py-1" style={{ color: '#2a9a70' }}>
                                <span>Sudah dibayar</span>
                                <span className="num">− {formatRupiah(invoice.amount_paid)}</span>
                            </div>
                        )}
                        <div
                            className="mt-2 flex items-center justify-between rounded-lg px-4 py-3 text-white"
                            style={{ background: settled ? 'linear-gradient(135deg,#4ddba8,#2fa57b)' : 'linear-gradient(135deg,#4cb6f5,#3d86ea)' }}
                        >
                            <span className="text-[8pt] font-semibold tracking-[0.12em] uppercase">{settled ? 'Lunas' : 'Sisa tagihan'}</span>
                            <span className="num text-[14pt] font-extrabold">{formatRupiah(settled ? invoice.total : remaining)}</span>
                        </div>
                        {settled && invoice.paid_at && (
                            <div className="mt-1.5 text-right text-[8pt]" style={{ color: MUTED }}>
                                Dilunasi {formatDate(invoice.paid_at)}
                            </div>
                        )}
                    </div>
                </div>

                {showPay && payUrl && (
                    <section className="mt-8 flex items-center gap-5 rounded-xl border border-dashed p-4" style={{ borderColor: `${ACCENT}88` }}>
                        <div className="rounded-lg bg-white p-1.5 ring-1 ring-slate-200">
                            <QRCodeSVG value={payUrl} size={92} level="M" />
                        </div>
                        <div className="text-[9pt] leading-snug">
                            <div className="text-[10.5pt] font-bold">Bayar online, kapan saja</div>
                            <p style={{ color: MUTED }} className="mt-0.5">
                                Pindai kode QR atau buka tautan berikut untuk membayar lewat QRIS atau Virtual Account. Layanan otomatis aktif setelah pembayaran terkonfirmasi.
                            </p>
                            <div className="num mt-1 text-[8.5pt] font-semibold break-all" style={{ color: ACCENT }}>
                                {payUrl}
                            </div>
                        </div>
                    </section>
                )}

                {company.bank_accounts.length > 0 && !settled && invoice.status !== 'cancelled' && (
                    <section className="mt-5">
                        <div style={{ color: ACCENT }} className="text-[7.5pt] font-bold tracking-[0.14em] uppercase">
                            Pembayaran via transfer bank
                        </div>
                        <div className="mt-1.5 grid grid-cols-2 gap-3">
                            {company.bank_accounts.map((account, index) => (
                                <div key={index} className="rounded-lg border border-slate-200 px-4 py-2.5" style={{ background: '#f8fafc' }}>
                                    <div className="text-[8pt] font-bold tracking-wide uppercase" style={{ color: MUTED }}>
                                        {account.bank}
                                    </div>
                                    <div className="num text-[13pt] leading-tight font-extrabold tracking-wider">{account.number}</div>
                                    {account.holder && <div className="text-[8.5pt]">a.n. {account.holder}</div>}
                                </div>
                            ))}
                        </div>
                        <p className="mt-1.5 text-[8pt]" style={{ color: MUTED }}>
                            Cantumkan nomor invoice <span className="num font-semibold">{invoice.invoice_number}</span> pada berita transfer, lalu kirim bukti ke WhatsApp CS.
                        </p>
                    </section>
                )}

                <footer className="mt-auto pt-8">
                    <div className="border-t border-slate-200 pt-3 text-center">
                        <div className="text-[9pt] font-semibold">Terima kasih atas kepercayaan Anda.</div>
                        {contact && (
                            <div className="num mt-0.5 text-[8pt]" style={{ color: MUTED }}>
                                Pertanyaan tagihan: {contact}
                            </div>
                        )}
                        <div className="mt-1 text-[7pt]" style={{ color: '#94a3b8' }}>
                            Dokumen ini dibuat otomatis oleh sistem dan sah tanpa tanda tangan.
                        </div>
                    </div>
                </footer>
            </div>
        </div>
    );
}

/** Desain ringkas setengah A4 (210 x 148,5 mm): dua invoice per lembar. */
function HalfInvoice({ doc, company }: { doc: Doc; company: Company }) {
    const brand = useBrand();
    const { invoice, billTo, payUrl } = doc;
    const stamp = statusStamp[invoice.status];
    const remaining = Math.max(0, invoice.total - invoice.amount_paid);
    const settled = invoice.status === 'paid';
    const open = invoice.status === 'unpaid' || invoice.status === 'partial';
    const shownItems = invoice.items.slice(0, HALF_MAX_ITEMS);
    const hiddenItems = invoice.items.slice(HALF_MAX_ITEMS);
    const contact = [company.whatsapp ? `WhatsApp ${company.whatsapp}` : null, company.email].filter(Boolean).join(' · ');
    const banks = company.bank_accounts.slice(0, 2);

    return (
        <div className="half-invoice relative flex h-[148.5mm] w-[210mm] flex-col overflow-hidden bg-white" style={{ printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact', fontFamily: FONT, color: INK }}>
            <div className="h-[2.5mm] shrink-0" style={{ background: `linear-gradient(90deg, #a5e3fb 0%, #6cc4f7 50%, #4a9af0 100%)` }} />

            {(settled || invoice.status === 'cancelled') && (
                <div
                    className="pointer-events-none absolute top-[56mm] right-[12mm] -rotate-12 rounded-md border-[0.9mm] px-5 py-1 text-[26pt] font-extrabold tracking-[0.2em] opacity-[0.12] select-none"
                    style={{ color: stamp.color, borderColor: stamp.color }}
                >
                    {stamp.label}
                </div>
            )}

            <div className="flex min-h-0 flex-1 flex-col px-[12mm] pt-[4mm] pb-[3.5mm]">
                <header className="flex items-start justify-between gap-4">
                    <div className="flex min-w-0 items-center gap-2.5">
                        <BrandLogo size="md" />
                        <div className="min-w-0">
                            <div className="text-[11.5pt] leading-tight font-extrabold">{company.name || brand.name}</div>
                            {(company.address || company.tagline) && (
                                <div style={{ color: MUTED }} className="max-w-[92mm] truncate text-[7pt]">
                                    {company.address ?? company.tagline}
                                </div>
                            )}
                        </div>
                    </div>
                    <div className="shrink-0 text-right">
                        <div className="flex items-center justify-end gap-2">
                            <span className="text-[17pt] leading-none font-extrabold tracking-[0.14em]" style={{ color: ACCENT }}>
                                INVOICE
                            </span>
                        </div>
                        <div className="mt-1 flex items-center justify-end gap-2">
                            <span className="num text-[9pt] font-bold">{invoice.invoice_number}</span>
                            <span className="rounded-full px-2 py-0.5 text-[6.5pt] font-bold tracking-[0.1em]" style={{ color: stamp.color, background: `${stamp.color}1a`, border: `0.25mm solid ${stamp.color}55` }}>
                                {stamp.label}
                            </span>
                        </div>
                    </div>
                </header>

                <section className="mt-2.5 grid grid-cols-[1.25fr_1fr] gap-5 rounded-lg border border-slate-200 px-4 py-2.5" style={{ background: 'linear-gradient(135deg,#eef7ff 0%,#f8fafc 100%)' }}>
                    <div className="min-w-0">
                        <div style={{ color: ACCENT }} className="text-[6.5pt] font-bold tracking-[0.14em] uppercase">
                            Ditagihkan kepada
                        </div>
                        <div className="mt-0.5 truncate text-[10.5pt] leading-tight font-bold">{billTo.name}</div>
                        <div className="num text-[7.5pt] leading-snug" style={{ color: MUTED }}>
                            {[billTo.code ? `ID ${billTo.code}` : null, billTo.package, billTo.phone].filter(Boolean).join(' · ')}
                        </div>
                        {billTo.address && <div className="line-clamp-2 text-[7.5pt] leading-snug">{billTo.address}</div>}
                    </div>
                    <div className="grid grid-cols-2 content-start gap-x-3 gap-y-1.5">
                        <Meta small label="Terbit" value={formatDate(invoice.issue_date)} />
                        <Meta small strong label="Jatuh tempo" value={formatDate(invoice.due_date)} />
                        <div className="col-span-2">
                            <Meta small label="Periode layanan" value={`${formatDate(invoice.period_start)} – ${formatDate(invoice.period_end)}`} />
                        </div>
                    </div>
                </section>

                <table className="mt-2.5 w-full border-collapse text-[8.5pt]">
                    <thead>
                        <tr style={{ background: 'linear-gradient(90deg,#4cb6f5,#3f8cee)', color: '#fff' }}>
                            <th className="rounded-l px-2.5 py-1 text-left text-[7pt] font-semibold tracking-[0.1em] uppercase">Deskripsi</th>
                            <th className="w-[12mm] px-2 py-1 text-center text-[7pt] font-semibold tracking-[0.1em] uppercase">Qty</th>
                            <th className="w-[30mm] px-2 py-1 text-right text-[7pt] font-semibold tracking-[0.1em] uppercase">Harga</th>
                            <th className="w-[32mm] rounded-r px-2.5 py-1 text-right text-[7pt] font-semibold tracking-[0.1em] uppercase">Jumlah</th>
                        </tr>
                    </thead>
                    <tbody>
                        {shownItems.map((item, index) => (
                            <tr key={index} className="border-b border-slate-200 align-top">
                                <td className="px-2.5 py-1 leading-tight">{item.description}</td>
                                <td className="num px-2 py-1 text-center">{item.quantity}</td>
                                <td className="num px-2 py-1 text-right">{formatRupiah(item.unit_price)}</td>
                                <td className="num px-2.5 py-1 text-right font-semibold">{formatRupiah(item.amount)}</td>
                            </tr>
                        ))}
                        {hiddenItems.length > 0 && (
                            <tr className="border-b border-slate-200">
                                <td className="px-2.5 py-1 italic" colSpan={3} style={{ color: MUTED }}>
                                    + {hiddenItems.length} item lainnya
                                </td>
                                <td className="num px-2.5 py-1 text-right font-semibold">{formatRupiah(hiddenItems.reduce((sum, item) => sum + item.amount, 0))}</td>
                            </tr>
                        )}
                        {invoice.items.length === 0 && (
                            <tr>
                                <td colSpan={4} className="px-3 py-2 text-center" style={{ color: MUTED }}>
                                    Tidak ada rincian item.
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>

                <div className="mt-2.5 flex min-h-0 flex-1 items-start justify-between gap-5">
                    <div className="min-w-0 flex-1">
                        {open && banks.length > 0 && (
                            <div>
                                <div style={{ color: ACCENT }} className="text-[6.5pt] font-bold tracking-[0.14em] uppercase">
                                    Transfer bank
                                </div>
                                <div className="mt-1 flex flex-wrap gap-2">
                                    {banks.map((account, index) => (
                                        <div key={index} className="rounded-md border border-slate-200 px-2.5 py-1" style={{ background: '#f8fafc' }}>
                                            <div className="text-[6.5pt] font-bold tracking-wide uppercase" style={{ color: MUTED }}>
                                                {account.bank}
                                            </div>
                                            <div className="num text-[10pt] leading-tight font-extrabold tracking-wider">{account.number}</div>
                                            {account.holder && <div className="text-[6.5pt]">a.n. {account.holder}</div>}
                                        </div>
                                    ))}
                                </div>
                                <p className="mt-1 text-[6.5pt] leading-tight" style={{ color: MUTED }}>
                                    Cantumkan nomor invoice pada berita transfer, kirim bukti ke WhatsApp CS.
                                </p>
                            </div>
                        )}
                        {!open && invoice.payments.length > 0 && (
                            <ul className="space-y-0.5 text-[7.5pt]">
                                {invoice.payments.slice(0, 3).map((payment, index) => (
                                    <li key={index} className="flex justify-between gap-3 border-b border-dashed border-slate-200 pb-0.5">
                                        <span>
                                            {formatDate(payment.paid_at)} · {receiptMethodLabels[payment.method] ?? payment.method}
                                        </span>
                                        <span className="num font-semibold">{formatRupiah(payment.amount)}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {invoice.notes && <p className="mt-1 line-clamp-2 text-[7pt] leading-tight whitespace-pre-line">{invoice.notes}</p>}
                    </div>

                    {open && payUrl && (
                        <div className="flex shrink-0 items-center gap-2">
                            <div className="rounded-md bg-white p-1 ring-1 ring-slate-200">
                                <QRCodeSVG value={payUrl} size={54} level="M" />
                            </div>
                            <div className="w-[24mm] text-[6.5pt] leading-tight" style={{ color: MUTED }}>
                                <div className="text-[7.5pt] font-bold" style={{ color: INK }}>
                                    Bayar online
                                </div>
                                Scan untuk QRIS / Virtual Account
                            </div>
                        </div>
                    )}

                    <div className="w-[56mm] shrink-0 text-[8.5pt]">
                        {(invoice.discount > 0 || invoice.tax > 0) && (
                            <div className="flex justify-between py-0.5">
                                <span style={{ color: MUTED }}>Subtotal</span>
                                <span className="num">{formatRupiah(invoice.subtotal)}</span>
                            </div>
                        )}
                        {invoice.discount > 0 && (
                            <div className="flex justify-between py-0.5">
                                <span style={{ color: MUTED }}>Diskon</span>
                                <span className="num">− {formatRupiah(invoice.discount)}</span>
                            </div>
                        )}
                        {invoice.tax > 0 && (
                            <div className="flex justify-between py-0.5">
                                <span style={{ color: MUTED }}>Pajak</span>
                                <span className="num">{formatRupiah(invoice.tax)}</span>
                            </div>
                        )}
                        <div className="flex justify-between border-t border-slate-300 py-1 font-bold">
                            <span>Total</span>
                            <span className="num">{formatRupiah(invoice.total)}</span>
                        </div>
                        {invoice.amount_paid > 0 && !settled && (
                            <div className="flex justify-between py-0.5" style={{ color: '#2a9a70' }}>
                                <span>Dibayar</span>
                                <span className="num">− {formatRupiah(invoice.amount_paid)}</span>
                            </div>
                        )}
                        <div
                            className="mt-1 flex items-center justify-between rounded-md px-3 py-1.5 text-white"
                            style={{ background: settled ? 'linear-gradient(135deg,#4ddba8,#2fa57b)' : 'linear-gradient(135deg,#4cb6f5,#3d86ea)' }}
                        >
                            <span className="text-[6.5pt] font-semibold tracking-[0.12em] uppercase">{settled ? 'Lunas' : 'Sisa'}</span>
                            <span className="num text-[11pt] font-extrabold">{formatRupiah(settled ? invoice.total : remaining)}</span>
                        </div>
                    </div>
                </div>

                <footer className="mt-1.5 shrink-0 border-t border-slate-200 pt-1 text-center text-[6.5pt]" style={{ color: MUTED }}>
                    Terima kasih atas kepercayaan Anda{contact ? ` · ${contact}` : ''} · Dokumen sah tanpa tanda tangan
                </footer>
            </div>
        </div>
    );
}

function ReceiptRow({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
    return (
        <div className={`flex justify-between gap-2 ${strong ? 'font-bold' : ''}`}>
            <span className="shrink-0">{label}</span>
            <span className="num min-w-0 text-right">{value}</span>
        </div>
    );
}

const Rule = () => <div className="my-[1.5mm] border-t border-dashed border-black" />;

/** Struk printer termal: hitam putih, satu kolom. Area cetak 48mm (kertas 58mm) atau 72mm (kertas 80mm). */
function ThermalInvoice({ doc, company, narrow }: { doc: Doc; company: Company; narrow: boolean }) {
    const brand = useBrand();
    const { invoice, billTo, payUrl } = doc;
    const settled = invoice.status === 'paid';
    const open = invoice.status === 'unpaid' || invoice.status === 'partial';
    const remaining = Math.max(0, invoice.total - invoice.amount_paid);

    return (
        <div
            className={`receipt mx-auto bg-white py-[3mm] leading-snug break-words text-black shadow-xl ${narrow ? 'w-[58mm] px-[5mm] text-[8pt]' : 'w-[80mm] px-[4mm] text-[9pt]'}`}
            style={{ fontFamily: FONT }}
        >
            <div className="text-center">
                <div className="text-[1.3em] leading-tight font-extrabold">{company.name || brand.name}</div>
                {company.address && <div>{company.address}</div>}
                {company.whatsapp && <div className="num">WA {company.whatsapp}</div>}
            </div>
            <Rule />
            <div className="text-center">
                <div className="num font-bold">{invoice.invoice_number}</div>
                <div className="font-extrabold tracking-widest">{statusStamp[invoice.status].label}</div>
            </div>
            <Rule />
            <div className="font-bold">{billTo.name}</div>
            {billTo.code && <div className="num">ID {billTo.code}</div>}
            {billTo.package && <div>{billTo.package}</div>}
            <ReceiptRow label="Terbit" value={formatDate(invoice.issue_date)} />
            <ReceiptRow label="Jatuh tempo" value={formatDate(invoice.due_date)} strong />
            <div className="num">
                Periode {formatDate(invoice.period_start)} – {formatDate(invoice.period_end)}
            </div>
            <Rule />
            {invoice.items.map((item, index) => (
                <div key={index} className="mb-[1mm]">
                    <div>{item.description}</div>
                    <ReceiptRow label={`${item.quantity} x ${formatRupiah(item.unit_price)}`} value={formatRupiah(item.amount)} />
                </div>
            ))}
            <Rule />
            {(invoice.discount > 0 || invoice.tax > 0) && <ReceiptRow label="Subtotal" value={formatRupiah(invoice.subtotal)} />}
            {invoice.discount > 0 && <ReceiptRow label="Diskon" value={`− ${formatRupiah(invoice.discount)}`} />}
            {invoice.tax > 0 && <ReceiptRow label="Pajak" value={formatRupiah(invoice.tax)} />}
            <ReceiptRow label="Total" value={formatRupiah(invoice.total)} strong />
            {invoice.amount_paid > 0 && <ReceiptRow label="Dibayar" value={formatRupiah(invoice.amount_paid)} />}
            {!settled && invoice.status !== 'cancelled' && (
                <div className="text-[1.2em]">
                    <ReceiptRow label="Sisa" value={formatRupiah(remaining)} strong />
                </div>
            )}
            {invoice.payments.length > 0 && (
                <>
                    <Rule />
                    {invoice.payments.map((payment, index) => (
                        <ReceiptRow key={index} label={`${formatDate(payment.paid_at)} ${receiptMethodLabels[payment.method] ?? payment.method}`} value={formatRupiah(payment.amount)} />
                    ))}
                </>
            )}
            {invoice.notes && (
                <>
                    <Rule />
                    <div className="whitespace-pre-line">{invoice.notes}</div>
                </>
            )}
            {open && company.bank_accounts.length > 0 && (
                <>
                    <Rule />
                    <div className="font-bold">Transfer bank</div>
                    {company.bank_accounts.map((account, index) => (
                        <div key={index} className="mt-[1mm]">
                            <div className="num font-bold">
                                {account.bank} {account.number}
                            </div>
                            {account.holder && <div>a.n. {account.holder}</div>}
                        </div>
                    ))}
                </>
            )}
            {open && payUrl && (
                <>
                    <Rule />
                    <div className="flex flex-col items-center gap-[1mm] text-center">
                        <QRCodeSVG value={payUrl} size={narrow ? 120 : 144} level="M" />
                        <div>Scan untuk bayar online (QRIS / VA)</div>
                    </div>
                </>
            )}
            <Rule />
            <div className="text-center">Terima kasih atas kepercayaan Anda.</div>
        </div>
    );
}

/** Tinggi kertas struk mengikuti isinya, supaya printer tidak mengeluarkan kertas kosong. */
function printReceipts(paperWidth: number): void {
    const height = Math.max(...Array.from(document.querySelectorAll<HTMLElement>('.receipt'), (receipt) => receipt.offsetHeight));
    const style = document.createElement('style');
    style.textContent = `@page { size: ${paperWidth}mm ${Math.ceil((height / 96) * 25.4) + 2}mm; margin: 0; }`;
    document.head.appendChild(style);
    window.addEventListener('afterprint', () => style.remove(), { once: true });
    window.print();
}

type Props = { documents: Doc[]; company: Company };

export default function PrintInvoice({ documents, company }: Props) {
    const brand = useBrand();
    const layout = readLayout();
    const half = layout === 'half';
    const paperWidth = layout === 'thermal58' ? 58 : layout === 'thermal80' ? 80 : null;
    const single = documents.length === 1;
    const scale = useSheetScale();

    /** Pada layout setengah halaman, invoice dengan nama pelanggan yang sama hanya dicetak sekali (yang pertama); sisanya diberi tahu di toolbar. */
    const seen = new Set<string>();
    const halves: Doc[] = [];
    const skipped: Doc[] = [];

    for (const doc of documents) {
        const key = doc.billTo.name.trim().toLowerCase();

        if (seen.has(key)) {
            skipped.push(doc);
        } else {
            seen.add(key);
            halves.push(doc);
        }
    }

    const sheets = Array.from({ length: Math.ceil(halves.length / 2) }, (_, index) => halves.slice(index * 2, index * 2 + 2));

    const changeLayout = (value: Layout) =>
        router.get(window.location.pathname, { ...Object.fromEntries(new URLSearchParams(window.location.search)), layout: value === 'full' ? undefined : value }, { replace: true });

    return (
        <div className="min-h-screen bg-neutral-200 py-6 text-[#0f172a] print:bg-white print:py-0">
            <Head title={single ? `Invoice ${documents[0].invoice.invoice_number}` : `Cetak ${documents.length} invoice`} />
            <style>{`@page { ${paperWidth ? '' : 'size: A4; '}margin: 0; } @media print { .receipt { box-shadow: none !important; margin: 0 !important; break-after: page; } .receipt:last-child { break-after: auto; } .sheet-stage { zoom: 1 !important; } .no-print { display: none !important; } body { background: #fff !important; } .sheet, .a4-half { box-shadow: none !important; margin: 0 !important; break-after: page; } .sheet:last-child, .a4-half:last-child { break-after: auto; } }`}</style>

            <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full flex-wrap items-center justify-between gap-3 px-2">
                <div className="text-sm text-neutral-600">
                    {single ? (
                        <>
                            Invoice <span className="num font-semibold text-neutral-900">{documents[0].invoice.invoice_number}</span>
                        </>
                    ) : (
                        <span className="num font-semibold text-neutral-900">{documents.length} invoice</span>
                    )}
                    {half && <span className="num"> · {sheets.length} lembar A4</span>}
                    {half && skipped.length > 0 && (
                        <div className="mt-0.5 text-xs text-amber-700">
                            Nama pelanggan sama, tidak dicetak: <span className="num">{skipped.map((doc) => doc.invoice.invoice_number).join(', ')}</span>
                        </div>
                    )}
                </div>
                <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                    <div className="flex gap-1 rounded-lg bg-neutral-300/60 p-1 text-sm">
                        {layouts.map(({ value, label }) => (
                            <button
                                key={value}
                                type="button"
                                onClick={() => changeLayout(value)}
                                className={`flex-1 rounded-md px-3 py-1 font-medium whitespace-nowrap ${layout === value ? 'bg-white text-neutral-900 shadow-sm' : 'text-neutral-600 hover:text-neutral-900'}`}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                    <button
                        type="button"
                        onClick={() => (paperWidth ? printReceipts(paperWidth) : window.print())}
                        className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#2f7de1] px-4 py-2 text-sm font-semibold text-white shadow hover:bg-[#2468cc]"
                    >
                        <Printer className="size-4" /> Cetak / Simpan PDF
                    </button>
                </div>
            </div>

            {paperWidth && (
                <div className="no-print mx-auto mb-4 max-w-md px-2">
                    <DirectPrintBar paper={paperWidth} count={documents.length} noun="invoice" receipt={(index) => invoiceReceipt(documents[index], { ...company, name: company.name || brand.name }, paperWidth, qrModules)} />
                </div>
            )}

            {paperWidth ? (
                <div className="space-y-4 print:space-y-0">
                    {documents.map((doc) => (
                        <ThermalInvoice key={doc.invoice.id} doc={doc} company={company} narrow={paperWidth === 58} />
                    ))}
                </div>
            ) : half ? (
                <div className="sheet-stage space-y-6 print:space-y-0" style={{ zoom: scale }}>
                    {sheets.map((sheet, index) => (
                        <div key={index} className="a4-half mx-auto flex h-[297mm] w-[210mm] flex-col bg-white shadow-xl">
                            <HalfInvoice doc={sheet[0]} company={company} />
                            <div className="relative h-0 border-t border-dashed border-slate-400">
                                <span className="absolute -top-[1.6mm] left-1/2 -translate-x-1/2 bg-white px-2 text-[6pt] tracking-widest text-slate-400">✂ POTONG DI SINI</span>
                            </div>
                            {sheet[1] ? <HalfInvoice doc={sheet[1]} company={company} /> : <div className="h-[148.5mm]" />}
                        </div>
                    ))}
                </div>
            ) : (
                <div className="sheet-stage space-y-6 print:space-y-0" style={{ zoom: scale }}>
                    {documents.map((doc) => (
                        <FullInvoice key={doc.invoice.id} doc={doc} company={company} />
                    ))}
                </div>
            )}
        </div>
    );
}
