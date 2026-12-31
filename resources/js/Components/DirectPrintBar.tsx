import { Printer } from 'lucide-react';
import { useState } from 'react';

import { type PaperWidth, rawbtUrl } from '@/lib/escpos';
import { qrModules } from '@/lib/qrModules';
import { testReceipt } from '@/lib/thermalReceipts';

/** Dikirim bertahap supaya tautan ke RawBT tidak terlalu besar dan memori printer portabel tidak penuh. */
const PER_SEND = 10;

type Props = { paper: PaperWidth; count: number; noun: string; receipt: (index: number) => number[] };

/** Cetak langsung ke printer Bluetooth lewat aplikasi RawBT; hanya tampil di Android. */
export function DirectPrintBar({ paper, count, noun, receipt }: Props) {
    const [sent, setSent] = useState(0);

    if (!/android/i.test(navigator.userAgent)) {
        return null;
    }

    const start = sent >= count ? 0 : sent;
    const end = Math.min(start + PER_SEND, count);

    const printNext = () => {
        window.location.href = rawbtUrl(Array.from({ length: end - start }, (_, index) => receipt(start + index)));
        setSent(end);
    };

    return (
        <div className="no-print w-full rounded-lg border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950">
            <div className="flex flex-wrap gap-2">
                <button
                    type="button"
                    onClick={printNext}
                    disabled={count === 0}
                    className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-[#2f7de1] px-4 py-2.5 font-semibold whitespace-nowrap text-white shadow hover:bg-[#2468c0] disabled:opacity-50"
                >
                    <Printer className="size-4" /> Cetak langsung
                    {count > PER_SEND && (
                        <span className="num">
                            {start + 1}–{end}
                        </span>
                    )}
                </button>
                <button
                    type="button"
                    onClick={() => (window.location.href = rawbtUrl([testReceipt(paper, qrModules)]))}
                    className="rounded-lg border border-sky-300 bg-white px-4 py-2.5 font-medium whitespace-nowrap"
                >
                    Tes cetak
                </button>
            </div>
            {count > PER_SEND && (
                <p className="num mt-2 text-xs">
                    {count} {noun} dikirim bertahap, {PER_SEND} per ketukan. Tunggu printer selesai sebelum melanjutkan.
                    {sent > 0 && ` Terkirim ${sent} dari ${count}.`}
                </p>
            )}
            <details className="mt-2 text-xs">
                <summary className="cursor-pointer font-medium">Cara menyambungkan printer</summary>
                <ol className="mt-1 list-decimal space-y-0.5 pl-4">
                    <li>Nyalakan printer, lalu sandingkan lewat pengaturan Bluetooth HP.</li>
                    <li>Pasang aplikasi RawBT dari Play Store, lalu pilih printer Bluetooth tersebut di pengaturannya.</li>
                    <li>Kembali ke halaman ini dan ketuk Tes cetak.</li>
                </ol>
            </details>
        </div>
    );
}
