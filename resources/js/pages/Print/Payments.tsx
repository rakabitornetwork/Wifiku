import { Head, router } from '@inertiajs/react';
import { ArrowLeft, Printer } from 'lucide-react';

import { BrandLogo, useBrand } from '@/Components/BrandLogo';
import { formatDateTime, formatNumber, formatRupiah, paymentMethodLabels } from '@/lib/utils';
import type { PaymentReportRow, PaymentSummary } from '@/pages/Reports/Payments';

type Company = { name: string; address: string | null; whatsapp: string | null; email: string | null };

type Props = { month: string; payments: PaymentReportRow[]; summary: PaymentSummary; company: Company; printedBy: string | null };

export default function PrintPayments({ month, payments, summary, company, printedBy }: Props) {
    const brand = useBrand();
    const period = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date(`${month}-01T00:00:00`));
    const printedAt = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short' }).format(new Date());
    const cell = 'border-b border-slate-200 px-2 py-1';

    return (
        <div className="min-h-screen bg-neutral-200 py-6 text-[#0f172a] print:bg-white print:py-0">
            <Head title={`Laporan Pembayaran ${period}`} />
            <style>{`@page { size: A4; margin: 12mm; } @media print { .no-print { display: none !important; } body { background: #fff !important; } .sheet { box-shadow: none !important; margin: 0 !important; width: auto !important; padding: 0 !important; } }`}</style>

            <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full flex-wrap items-center justify-between gap-3 px-2">
                <div className="text-sm text-neutral-600">
                    Pratinjau cetak · <span className="font-semibold text-neutral-900">Pembayaran {period}</span>
                </div>
                <div className="flex items-center gap-2">
                    <button type="button" onClick={() => (window.history.length > 1 && document.referrer ? window.history.back() : router.visit('/reports/payments', { data: { month } }))} className="inline-flex items-center gap-2 rounded-lg bg-neutral-300/60 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-300">
                        <ArrowLeft className="size-4" /> Kembali
                    </button>
                    <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-[#2f7de1] px-4 py-2 text-sm font-semibold text-white shadow hover:bg-[#2468cc]">
                        <Printer className="size-4" /> Cetak / Simpan PDF
                    </button>
                </div>
            </div>

            <div className="sheet mx-auto w-[210mm] max-w-full bg-white p-[12mm] text-[8.5pt] shadow-xl">
                <header className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                    <div className="flex min-w-0 items-center gap-3">
                        <BrandLogo size="md" />
                        <div className="min-w-0">
                            <div className="text-[13pt] leading-tight font-extrabold">{company.name || brand.name}</div>
                            {company.address && <div className="max-w-[95mm] text-[7.5pt] text-slate-500">{company.address}</div>}
                            <div className="num text-[7.5pt] text-slate-500">{[company.whatsapp ? `WhatsApp ${company.whatsapp}` : null, company.email].filter(Boolean).join(' · ')}</div>
                        </div>
                    </div>
                    <div className="shrink-0 text-right">
                        <div className="text-[14pt] leading-none font-extrabold tracking-[0.08em] text-[#2f7de1]">LAPORAN PEMBAYARAN</div>
                        <div className="num mt-1 text-[10pt] font-bold">Periode {period}</div>
                    </div>
                </header>

                <section className="mt-4 flex flex-wrap gap-x-6 gap-y-1">
                    <div>
                        Total diterima <span className="num font-bold">{formatRupiah(summary.total)}</span>
                    </div>
                    <div>
                        Pelanggan membayar <span className="num font-bold">{formatNumber(summary.payers)}</span>
                    </div>
                    {Object.entries(summary.by_method).map(([method, amount]) => (
                        <div key={method}>
                            {paymentMethodLabels[method] ?? method} <span className="num font-bold">{formatRupiah(amount)}</span>
                        </div>
                    ))}
                    {summary.mitra_cash > 0 && (
                        <div>
                            Termasuk diterima mitra <span className="num font-bold">{formatRupiah(summary.mitra_cash)}</span>
                        </div>
                    )}
                </section>

                <table className="mt-3 w-full border-collapse border-t border-slate-200">
                    <thead>
                        <tr className="text-left text-[7pt] tracking-wider text-slate-500 uppercase">
                            {['No', 'Tanggal bayar', 'Pelanggan', 'No. invoice', 'Metode', 'Diterima oleh'].map((label) => (
                                <th key={label} className={cell}>
                                    {label}
                                </th>
                            ))}
                            <th className={`${cell} text-right`}>Nominal</th>
                        </tr>
                    </thead>
                    <tbody>
                        {payments.map((payment, index) => (
                            <tr key={payment.id} className="break-inside-avoid align-top">
                                <td className={`${cell} num`}>{index + 1}</td>
                                <td className={`${cell} num`}>{formatDateTime(payment.paid_at)}</td>
                                <td className={cell}>{payment.payer}</td>
                                <td className={`${cell} num`}>{payment.invoice_number ?? '-'}</td>
                                <td className={cell}>{paymentMethodLabels[payment.method] ?? payment.method}</td>
                                <td className={cell}>{payment.receiver}</td>
                                <td className={`${cell} num text-right whitespace-nowrap`}>{formatRupiah(payment.amount)}</td>
                            </tr>
                        ))}
                        {payments.length === 0 && (
                            <tr>
                                <td colSpan={7} className={`${cell} text-center text-slate-500`}>
                                    Belum ada pembayaran.
                                </td>
                            </tr>
                        )}
                        <tr className="bg-slate-100 font-bold">
                            <td colSpan={6} className={cell}>
                                Total
                            </td>
                            <td className={`${cell} num text-right whitespace-nowrap`}>{formatRupiah(summary.total)}</td>
                        </tr>
                    </tbody>
                </table>

                <p className="mt-6 text-center text-[7.5pt] text-slate-400">
                    Dicetak {printedAt}
                    {printedBy ? ` oleh ${printedBy}` : ''} · Dokumen ini dibuat otomatis oleh sistem.
                </p>
            </div>
        </div>
    );
}
