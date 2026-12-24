import { Head, router } from '@inertiajs/react';
import { ArrowLeft, Printer } from 'lucide-react';

import { BrandLogo, useBrand } from '@/Components/BrandLogo';
import { formatRupiah } from '@/lib/utils';

type Report = {
    month: string;
    revenue: { pppoe: number; pppoe_by_method: Record<string, number>; vouchers: number; vpn: number; mitra_fee: number; total: number };
    mitra_cash: number;
    expenses: { total: number; by_category: { name: string; type: string; amount: number }[] };
    net_profit: number;
    margin: number | null;
};

type Trend = { month: string; revenue: number; expenses: number; net_profit: number }[];

type Company = { name: string; address: string | null; whatsapp: string | null; email: string | null };

const INK = '#1e293b';
const ACCENT = '#2f7de1';
const MUTED = '#64748b';
const GREEN = '#2a9a70';
const RED = '#d8564f';
const FONT = "'Plus Jakarta Sans', Inter, system-ui, sans-serif";

const methodLabels: Record<string, string> = { cash: 'Tunai (kasir)', gateway: 'Online (QRIS/VA)', transfer: 'Transfer' };

const monthLabel = (month: string, style: 'long' | 'short' = 'long') =>
    new Intl.DateTimeFormat('id-ID', style === 'long' ? { month: 'long', year: 'numeric' } : { month: 'short', year: '2-digit' }).format(new Date(`${month}-01T00:00:00`));

function Row({ label, value, strong = false, color }: { label: string; value: string; strong?: boolean; color?: string }) {
    return (
        <tr className={strong ? 'font-bold' : undefined} style={strong ? { background: '#f1f5f9', color } : { color }}>
            <td className="border-b border-slate-200 px-3 py-1.5">{label}</td>
            <td className="num border-b border-slate-200 px-3 py-1.5 text-right">{value}</td>
        </tr>
    );
}

function SectionTitle({ children }: { children: string }) {
    return (
        <div className="mb-1.5 text-[7.5pt] font-bold tracking-[0.14em] uppercase" style={{ color: ACCENT }}>
            {children}
        </div>
    );
}

export default function PrintProfitLoss({ report, trend, company, printedBy }: { report: Report; trend: Trend; company: Company; printedBy: string | null }) {
    const brand = useBrand();
    const profitable = report.net_profit >= 0;
    const peak = Math.max(1, ...trend.flatMap((item) => [item.revenue, item.expenses]));
    const contact = [company.whatsapp ? `WhatsApp ${company.whatsapp}` : null, company.email].filter(Boolean).join(' · ');
    const printedAt = new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short' }).format(new Date());

    return (
        <div className="min-h-screen bg-neutral-200 py-6 text-[#0f172a] print:bg-white print:py-0">
            <Head title={`Laporan Laba Rugi ${monthLabel(report.month)}`} />
            <style>{`@page { size: A4; margin: 0; } @media print { .no-print { display: none !important; } body { background: #fff !important; } .sheet { box-shadow: none !important; margin: 0 !important; } }`}</style>

            <div className="no-print mx-auto mb-4 flex w-[210mm] max-w-full flex-wrap items-center justify-between gap-3 px-2">
                <div className="text-sm text-neutral-600">
                    Pratinjau cetak · <span className="num font-semibold text-neutral-900">Laba Rugi {monthLabel(report.month)}</span> · 1 lembar A4
                </div>
                <div className="flex items-center gap-2">
                    <button type="button" onClick={() => (window.history.length > 1 && document.referrer ? window.history.back() : router.visit('/reports/profit-loss', { data: { month: report.month } }))} className="inline-flex items-center gap-2 rounded-lg bg-neutral-300/60 px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-300">
                        <ArrowLeft className="size-4" /> Kembali
                    </button>
                    <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-2 rounded-lg bg-[#2f7de1] px-4 py-2 text-sm font-semibold text-white shadow hover:bg-[#2468cc]">
                        <Printer className="size-4" /> Cetak / Simpan PDF
                    </button>
                </div>
            </div>

            <div className="sheet relative mx-auto flex min-h-[297mm] w-[210mm] max-w-full flex-col bg-white shadow-xl" style={{ printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact', fontFamily: FONT, color: INK }}>
                <div className="h-[3mm] shrink-0" style={{ background: 'linear-gradient(90deg, #a5e3fb 0%, #6cc4f7 50%, #4a9af0 100%)' }} />

                <div className="flex flex-1 flex-col px-[14mm] pt-[8mm] pb-[10mm] text-[9pt]">
                    <header className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                        <div className="flex min-w-0 items-center gap-3">
                            <BrandLogo size="md" />
                            <div className="min-w-0">
                                <div className="text-[13pt] leading-tight font-extrabold">{company.name || brand.name}</div>
                                {company.address && (
                                    <div className="max-w-[95mm] text-[7.5pt]" style={{ color: MUTED }}>
                                        {company.address}
                                    </div>
                                )}
                            </div>
                        </div>
                        <div className="shrink-0 text-right">
                            <div className="text-[16pt] leading-none font-extrabold tracking-[0.1em]" style={{ color: ACCENT }}>
                                LABA RUGI
                            </div>
                            <div className="num mt-1 text-[10pt] font-bold">Periode {monthLabel(report.month)}</div>
                        </div>
                    </header>

                    <section className="mt-5 grid grid-cols-3 gap-3">
                        {[
                            { label: 'Pendapatan', value: formatRupiah(report.revenue.total), color: GREEN },
                            { label: 'Pengeluaran (OPEX)', value: formatRupiah(report.expenses.total), color: RED },
                            { label: profitable ? 'Laba bersih' : 'Rugi bersih', value: formatRupiah(report.net_profit), color: profitable ? GREEN : RED, hint: report.margin !== null ? `Margin ${report.margin.toLocaleString('id-ID')}%` : null },
                        ].map((box) => (
                            <div key={box.label} className="rounded-lg border border-slate-200 px-4 py-3" style={{ background: 'linear-gradient(135deg,#eef7ff 0%,#f8fafc 100%)' }}>
                                <div className="text-[7pt] font-semibold tracking-[0.12em] uppercase" style={{ color: MUTED }}>
                                    {box.label}
                                </div>
                                <div className="num mt-0.5 text-[13pt] font-extrabold" style={{ color: box.color }}>
                                    {box.value}
                                </div>
                                {box.hint && (
                                    <div className="num text-[7.5pt]" style={{ color: MUTED }}>
                                        {box.hint}
                                    </div>
                                )}
                            </div>
                        ))}
                    </section>

                    <section className="mt-6">
                        <SectionTitle>Pendapatan</SectionTitle>
                        <table className="w-full border-collapse border-t border-slate-200">
                            <tbody>
                                {Object.entries(report.revenue.pppoe_by_method).map(([method, amount]) => (
                                    <Row key={method} label={`PPPoE — ${methodLabels[method] ?? method}`} value={formatRupiah(amount)} />
                                ))}
                                <Row label="Penjualan voucher hotspot" value={formatRupiah(report.revenue.vouchers)} />
                                {report.revenue.vpn > 0 && <Row label="VPN Tunnel" value={formatRupiah(report.revenue.vpn)} />}
                                {report.revenue.mitra_fee > 0 && <Row label="Biaya akses mitra" value={formatRupiah(report.revenue.mitra_fee)} />}
                                <Row strong label="Total pendapatan" value={formatRupiah(report.revenue.total)} />
                            </tbody>
                        </table>
                        {report.mitra_cash > 0 && (
                            <div className="mt-1 flex justify-between px-3 text-[8pt]" style={{ color: MUTED }}>
                                <span>Uang tunai diterima mitra (bukan pendapatan)</span>
                                <span className="num">{formatRupiah(report.mitra_cash)}</span>
                            </div>
                        )}
                    </section>

                    <section className="mt-6">
                        <SectionTitle>Pengeluaran per kategori</SectionTitle>
                        <table className="w-full border-collapse border-t border-slate-200">
                            <tbody>
                                {report.expenses.by_category.length === 0 && <Row label="Belum ada pengeluaran" value={formatRupiah(0)} color={MUTED} />}
                                {report.expenses.by_category.map((category) => (
                                    <Row key={category.name} label={category.name} value={formatRupiah(category.amount)} />
                                ))}
                                <Row strong label="Total pengeluaran" value={formatRupiah(report.expenses.total)} />
                            </tbody>
                        </table>
                    </section>

                    <div className="mt-4 flex items-center justify-between rounded-lg px-5 py-3 text-white" style={{ background: profitable ? 'linear-gradient(135deg,#4ddba8,#2fa57b)' : 'linear-gradient(135deg,#f08a84,#d8564f)' }}>
                        <span className="text-[9pt] font-semibold tracking-[0.12em] uppercase">{profitable ? 'Laba bersih' : 'Rugi bersih'}</span>
                        <span className="num text-[16pt] font-extrabold">{formatRupiah(report.net_profit)}</span>
                    </div>

                    <section className="mt-6 break-inside-avoid">
                        <SectionTitle>Tren 6 bulan</SectionTitle>
                        <table className="w-full border-collapse border-t border-slate-200 text-[8.5pt]">
                            <thead>
                                <tr style={{ color: MUTED }} className="text-[7pt] tracking-wider uppercase">
                                    <th className="px-3 py-1.5 text-left font-semibold">Bulan</th>
                                    <th className="px-3 py-1.5 text-right font-semibold">Pendapatan</th>
                                    <th className="px-3 py-1.5 text-right font-semibold">Pengeluaran</th>
                                    <th className="px-3 py-1.5 text-right font-semibold">Laba/Rugi</th>
                                    <th className="w-[32mm] px-3 py-1.5" />
                                </tr>
                            </thead>
                            <tbody>
                                {trend.map((item) => (
                                    <tr key={item.month} className={item.month === report.month ? 'font-bold' : undefined}>
                                        <td className="border-b border-slate-200 px-3 py-1.5">{monthLabel(item.month, 'short')}</td>
                                        <td className="num border-b border-slate-200 px-3 py-1.5 text-right">{formatRupiah(item.revenue)}</td>
                                        <td className="num border-b border-slate-200 px-3 py-1.5 text-right">{formatRupiah(item.expenses)}</td>
                                        <td className="num border-b border-slate-200 px-3 py-1.5 text-right" style={{ color: item.net_profit >= 0 ? GREEN : RED }}>
                                            {formatRupiah(item.net_profit)}
                                        </td>
                                        <td className="border-b border-slate-200 px-3 py-1.5">
                                            <div className="h-1.5 rounded-sm" style={{ width: `${(item.revenue / peak) * 100}%`, background: ACCENT, minWidth: item.revenue > 0 ? 2 : 0 }} />
                                            <div className="mt-0.5 h-1.5 rounded-sm" style={{ width: `${(item.expenses / peak) * 100}%`, background: '#f59e0b', minWidth: item.expenses > 0 ? 2 : 0 }} />
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        <div className="mt-1.5 flex gap-4 text-[7.5pt]" style={{ color: MUTED }}>
                            <span className="inline-flex items-center gap-1.5">
                                <span className="size-2 rounded-sm" style={{ background: ACCENT }} /> Pendapatan
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                                <span className="size-2 rounded-sm" style={{ background: '#f59e0b' }} /> Pengeluaran
                            </span>
                        </div>
                    </section>

                    <p className="mt-4 text-[7.5pt]" style={{ color: MUTED }}>
                        Pendapatan dihitung saat uang diterima; voucher dihitung saat login pertama.
                    </p>

                    <footer className="mt-auto pt-8">
                        <div className="border-t border-slate-200 pt-3 text-center text-[7.5pt]" style={{ color: MUTED }}>
                            {contact && <div className="num">{contact}</div>}
                            <div style={{ color: '#94a3b8' }}>
                                Dicetak {printedAt}
                                {printedBy ? ` oleh ${printedBy}` : ''} · Dokumen ini dibuat otomatis oleh sistem.
                            </div>
                        </div>
                    </footer>
                </div>
            </div>
        </div>
    );
}
