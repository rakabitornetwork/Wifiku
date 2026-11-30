import { MessageCircle, Wallet } from 'lucide-react';

export type MitraContact = { name: string; whatsapp_url: string | null };

/** Pengganti blok pembayaran online untuk pelanggan milik mitra: bayar tunai langsung ke mitra. */
export function MitraCashNotice({ mitra }: { mitra: MitraContact }) {
    return (
        <div className="space-y-3 p-5 text-center">
            <span className="mx-auto flex size-10 items-center justify-center rounded-full bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                <Wallet className="size-5" />
            </span>
            <p className="text-sm font-medium">Pembayaran dilakukan tunai melalui {mitra.name}</p>
            <p className="text-xs text-muted-foreground">Pembayaran online tidak tersedia untuk akun Anda. Hubungi mitra untuk membayar tagihan.</p>
            {mitra.whatsapp_url && (
                <a
                    href={mitra.whatsapp_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#1fa855] px-6 text-sm font-semibold text-white shadow-sm shadow-emerald-600/30 transition hover:bg-[#188f47]"
                >
                    <MessageCircle className="size-4" /> Hubungi {mitra.name}
                </a>
            )}
        </div>
    );
}
