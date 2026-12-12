import { Head, Link, usePage } from '@inertiajs/react';
import { ArrowLeft, Home } from 'lucide-react';
import { useState } from 'react';

import { BrandLogo, useBrand } from '@/Components/BrandLogo';
import { buttonClass } from '@/Components/ui/Button';

type SharedProps = { auth: { user: { name: string } } | null };

/** Kalimat error sengaja dibuat nyeleneh dan menyebalkan; satu dipilih acak tiap halaman dibuka. */
const messages: { title: string; body: string }[] = [
    {
        title: 'Halaman ini sudah punah.',
        body: 'Sama seperti dinosaurus, halaman yang kamu cari sudah tidak ada sejak 66 juta tahun lalu. Bedanya, dinosaurus punya alasan yang jelas. Kamu cuma salah ketik.',
    },
    {
        title: 'Wah, nyasar ya?',
        body: 'Tenang, bukan salah server. Server sudah bekerja keras. Yang kurang bekerja keras itu jarimu waktu mengetik alamatnya.',
    },
    {
        title: 'Ada. Cuma tidak untukmu.',
        body: 'Halamannya mungkin ada, mungkin juga tidak. Yang pasti, kamu tidak akan pernah tahu. Selamat penasaran.',
    },
    {
        title: 'Meteornya kena duluan.',
        body: 'Halaman ini sedang bersantai di dasar kawah Chicxulub. Jangan diganggu. Dia sudah tenang di sana.',
    },
    {
        title: '404. Iya, sekali lagi.',
        body: 'Kamu sudah baca angka di atas, kan? Jadi tidak perlu refresh sambil berharap hasilnya berubah. Itu namanya bukan optimis, itu namanya ngeyel.',
    },
    {
        title: 'Coba tebak, salah siapa?',
        body: 'Bukan salah kami. Bukan salah router. Bukan salah PPPoE. Silakan tebak sendiri sampai capek.',
    },
];

/** Halaman 404 mandiri (tanpa sidebar) agar tampil sama untuk tamu maupun pengguna yang sudah login. */
export default function NotFound() {
    const brand = useBrand();
    const { auth } = usePage<SharedProps>().props;
    const homeHref = auth ? '/dashboard' : '/';
    const [message] = useState(() => messages[Math.floor(Math.random() * messages.length)]);

    return (
        <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#050816] px-4 py-12 text-white">
            <Head title={`404, kamu nyasar · ${brand.name}`} />

            <div className="pointer-events-none absolute inset-0 bg-cover bg-center" style={{ backgroundImage: "url('/images/kepunahan-dinosaurus.jpg')" }} aria-hidden />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#050816]/80 via-[#0b1026]/75 to-[#050816]/95" aria-hidden />

            <div className="relative w-full max-w-lg text-center">
                <Link href={homeHref} className="inline-flex" aria-label="Ke beranda">
                    <BrandLogo size="lg" />
                </Link>

                <div className="mt-10 rounded-2xl border border-white/15 bg-black/35 p-8 shadow-2xl backdrop-blur-md sm:p-10">
                    <p className="bg-gradient-to-br from-orange-200 via-amber-300 to-rose-500 bg-clip-text text-7xl font-bold tracking-tight text-transparent tabular-nums sm:text-8xl">404</p>
                    <h1 className="mt-3 text-xl font-semibold tracking-tight sm:text-2xl">{message.title}</h1>
                    <p className="mt-3 text-sm leading-relaxed text-pretty text-slate-200/85">{message.body}</p>

                    <div className="mt-8 flex flex-col justify-center gap-2 sm:flex-row">
                        <button type="button" onClick={() => window.history.back()} className={buttonClass('close')}>
                            <ArrowLeft className="size-4" /> Mundur (percuma)
                        </button>
                        <Link href={homeHref} className={buttonClass('add')}>
                            <Home className="size-4" /> {auth ? 'Pulang ke Dashboard' : 'Pulang ke Beranda'}
                        </Link>
                    </div>

                    <p className="mt-6 text-xs text-slate-300/60">Info penting: menekan tombol di atas berkali-kali tidak membuat halamannya muncul.</p>
                </div>

                <p className="mt-6 text-xs text-slate-300/50">
                    © {new Date().getFullYear()} {brand.name} · Ilustrasi:{' '}
                    <a href="https://commons.wikimedia.org/wiki/File:Chicxulub_impact_-_artist_impression.jpg" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-white">
                        Don Davis / NASA
                    </a>
                </p>
            </div>
        </div>
    );
}
