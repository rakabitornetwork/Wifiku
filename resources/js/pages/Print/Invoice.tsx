import { Head } from '@inertiajs/react';
import { Printer } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';

import { BrandLogo, useBrand } from '@/Components/BrandLogo';
import { formatDate, formatRupiah } from '@/lib/utils';

type Props = {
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
        status: 'unpaid' | 'partial' | 'paid' | 'cancelled';
        paid_at: string | null;
        notes: string | null;
        items: { description: string; quantity: number; unit_price: number; amount: number }[];
        payments: { method: string; channel: string | null; amount: number; paid_at: string | null }[];
    };
    billTo: { name: string; code: string | null; phone: string | null; address: string | null; package: string | null };
    company: { name: string; tagline: string | null; address: string | null; whatsapp: string | null; email: string | null; bank_accounts: { bank: string; number: string; holder: string | null }[] };
    payUrl: string | null;
};

const INK = '#0f172a';
const ACCENT = '#0f766e';
const MUTED = '#64748b';

const statusStamp: Record<Props['invoice']['status'], { label: string; color: string }> = {
    paid: { label: 'LUNAS', color: '#047857' },
    partial: { label: 'DIBAYAR SEBAGIAN', color: '#b45309' },
    unpaid: { label: 'BELUM LUNAS', color: '#b91c1c' },
    cancelled: { label: 'DIBATALKAN', color: '#64748b' },
};

const methodLabel: Record<string, string> = { cash: 'Tunai', gateway: 'Payment Gateway', transfer: 'Transfer' };

function Meta({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
    return (
        <div>
            <div style={{ color: MUTED }} className="text-[7.5pt] font-semibold tracking-[0.12em] uppercase">
                {label}
            </div>
            <div className={`num mt-0.5 text-[10pt] ${strong ? 'font-bold' : 'font-medium'}`}>{value}</div>
        </div>
    );
}

export default function PrintInvoice({ invoice, billTo, company, payUrl }: Props) {
    const brand = useBrand();
    const stamp = statusStamp[invoice.status];
    const remaining = Math.max(0, invoice.total - invoice.amount_paid);
    const settled = invoice.status === 'paid';
    const showPay = payUrl !== null && (invoice.status === 'unpaid' || invoice.status === 'partial');
    const contact = [company.whatsapp ? `WhatsApp ${company.whatsapp}` : null, company.email].filter(Boolean).join('  ·  ');

    return (
        <div className="min-h-screen bg-neutral-200 py-6 text-[#0f172a] print:bg-white print:py-0">
            <Head title={`Invoice ${invoice.invoice_number}`} />
            <style>{`@page { size: A4; margin: 0; } @media print { .no-print { display: none !important; } body { background: #fff !important; } .sheet { box-shadow: none !important; margin: 0 !important; } }`}</style>

            <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full items-center justify-between gap-3 px-2">
                <div className="text-sm text-neutral-600">
                    Invoice <span className="num font-semibold text-neutral-900">{invoice.invoice_number}</span>
                </div>
                <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow hover:bg-teal-800">
                    <Printer className="size-4" /> Cetak / Simpan PDF
                </button>
            </div>

            <div
                className="sheet relative mx-auto flex min-h-[297mm] w-[210mm] max-w-full flex-col overflow-hidden bg-white shadow-xl"
                style={{ printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact', fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif", color: INK }}
            >
                <div className="h-[5mm]" style={{ background: `linear-gradient(90deg, ${ACCENT} 0%, #155e75 55%, #1e3a8a 100%)` }} />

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
                                {company.tagline && <div style={{ color: MUTED }} className="text-[8.5pt]">{company.tagline}</div>}
                                {company.address && <div style={{ color: MUTED }} className="mt-0.5 max-w-[82mm] text-[8pt] leading-snug">{company.address}</div>}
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

                    <section className="mt-8 grid grid-cols-[1.3fr_1fr] gap-8 rounded-xl border border-slate-200 p-5" style={{ background: 'linear-gradient(135deg,#f0fdfa 0%,#f8fafc 100%)' }}>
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
                            {billTo.package && (
                                <div className="mt-2 inline-block rounded bg-white px-2 py-0.5 text-[8pt] font-semibold ring-1 ring-slate-200">{billTo.package}</div>
                            )}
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
                            <tr style={{ background: ACCENT, color: '#fff' }}>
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
                                                    {formatDate(payment.paid_at)} · {methodLabel[payment.method] ?? payment.method}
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
                                <div className="flex justify-between py-1" style={{ color: '#047857' }}>
                                    <span>Sudah dibayar</span>
                                    <span className="num">− {formatRupiah(invoice.amount_paid)}</span>
                                </div>
                            )}
                            <div
                                className="mt-2 flex items-center justify-between rounded-lg px-4 py-3 text-white"
                                style={{ background: settled ? 'linear-gradient(135deg,#047857,#0f766e)' : 'linear-gradient(135deg,#0f766e,#1e3a8a)' }}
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
        </div>
    );
}
