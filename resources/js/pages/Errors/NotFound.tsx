import { Head, Link, usePage } from '@inertiajs/react';
import { ArrowLeft, Home } from 'lucide-react';
import { useEffect, useState } from 'react';

import { BrandLogo, useBrand } from '@/Components/BrandLogo';
import { buttonClass } from '@/Components/ui/Button';

type SharedProps = { auth: { user: { name: string } } | null };

/** Kalimat error sengaja dibuat nyeleneh dan menyebalkan; satu dipilih acak tiap halaman dibuka. */
const messages: { title: string; body: string }[] = [
    {
        title: 'Halamannya sudah jadi fosil.',
        body: 'Dinosaurus saja bisa punah cuma karena satu meteor, masa kamu heran halaman ini hilang cuma karena satu salah ketik? Tolong, introspeksi dulu.',
    },
    {
        title: 'Duh, kamu lagi.',
        body: 'Tersesat lagi? Peta ada, Google ada, menu juga ada di sebelah kiri. Tapi tentu saja kamu memilih jalur ninja yang berujung ke jurang.',
    },
    {
        title: 'Gunung meletus. Meteor jatuh. Halamannya pindah alam.',
        body: 'Kami sudah mencoba mencarinya. Sendirian. Sambil menghindari lava. Hasilnya nihil, dan kami sedikit gosong. Terima kasih sudah bertanya.',
    },
    {
        title: 'Tadinya ada, lho.',
        body: 'Sumpah. Tapi begitu kamu datang, dia langsung menghilang. Entah kenapa. Mungkin firasat.',
    },
    {
        title: 'Iya, memang 404. Sengaja.',
        body: 'Kami sengaja menghapusnya demi melihat seberapa lama kamu bakal menatap layar ini sambil berharap. Lumayan lama. Terima kasih atas waktunya.',
    },
    {
        title: 'T-Rex pun tahu halaman ini tidak ada.',
        body: 'Lihat dinosaurus di belakang itu. Tergeletak. Pasrah. Dia mencoba memuat halamanmu dari tadi. Sekarang dia sudah menyerah. Kamu kapan?',
    },
    {
        title: 'Kabar baik dan kabar buruk.',
        body: 'Kabar baiknya, internetmu lancar. Kabar buruknya, halamannya yang tidak ada. Kabar terburuknya, kamu tetap harus baca tulisan ini sampai habis.',
    },
    {
        title: 'Halaman ini sedang tidak ingin ditemukan.',
        body: 'Dia sedang butuh waktu sendiri. Tolong hormati privasinya. Dan tolong berhenti menekan Enter berkali-kali, dia bisa dengar.',
    },
];

/** Halaman 404 mandiri (tanpa sidebar) agar tampil sama untuk tamu maupun pengguna yang sudah login. */
export default function NotFound() {
    const brand = useBrand();
    const { auth } = usePage<SharedProps>().props;
    const homeHref = auth ? '/dashboard' : '/';

    // Halaman ini selalu pas satu layar: matikan scroll dan gutter scrollbar global (kolom kosong di tepi kanan HP).
    useEffect(() => {
        const root = document.documentElement;
        const previous = {
            overflow: root.style.overflow,
            gutter: root.style.scrollbarGutter,
        };
        root.style.overflow = 'hidden';
        root.style.scrollbarGutter = 'auto';

        return () => {
            root.style.overflow = previous.overflow;
            root.style.scrollbarGutter = previous.gutter;
        };
    }, []);

    const [message] = useState(() => messages[Math.floor(Math.random() * messages.length)]);

    return (
        <div className="relative flex h-dvh flex-col items-center justify-center overflow-hidden bg-[#050816] px-4 py-6 text-white">
            <Head title={`404, kamu nyasar lagi · ${brand.name}`} />

            <div
                className="pointer-events-none absolute inset-0 bg-cover bg-center"
                style={{
                    backgroundImage: "url('/images/404-kepunahan-v4.jpg')",
                }}
                aria-hidden
            />
            <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#050816]/10 via-transparent to-[#050816]/40" aria-hidden />

            <div className="relative flex min-h-0 w-full max-w-xl flex-1 flex-col items-center justify-center text-center">
                <Link href={homeHref} className="inline-flex" aria-label="Ke beranda">
                    <BrandLogo size="lg" />
                </Link>

                <div className="mt-5 rounded-2xl border border-white/15 bg-black/55 p-6 shadow-2xl backdrop-blur-md sm:mt-10 sm:p-10">
                    <p className="bg-gradient-to-br from-orange-200 via-amber-300 to-rose-500 bg-clip-text text-6xl font-bold sm:text-8xl tracking-tight text-transparent tabular-nums sm:text-8xl">
                        404
                    </p>
                    <h1 className="mt-3 text-xl font-semibold tracking-tight sm:text-2xl">{message.title}</h1>
                    <p className="mt-3 text-sm leading-relaxed text-pretty text-slate-200/85">{message.body}</p>

                    <div className="mt-6 flex flex-col justify-center gap-2 sm:mt-8 sm:flex-row sm:flex-wrap">
                        <button type="button" onClick={() => window.history.back()} className={buttonClass('close')}>
                            <ArrowLeft className="size-4" /> Mundur (percuma, tapi silakan)
                        </button>
                        <Link href={homeHref} className={buttonClass('add')}>
                            <Home className="size-4" /> {auth ? 'Pulang ke Dashboard (dasar nyasar)' : 'Pulang ke Beranda (dasar nyasar)'}
                        </Link>
                    </div>

                    <p className="mt-4 text-xs text-slate-300/60 sm:mt-6">
                        Info penting: menekan tombol di atas 40 kali tidak membuat halamannya muncul. Kami sudah menghitung. Kamu pasti penasaran, kan?
                    </p>
                </div>
            </div>

            <p className="relative shrink-0 px-4 pt-3 text-center text-xs text-slate-200/80 [text-shadow:0_1px_3px_rgb(0_0_0/0.9)]">
                © {new Date().getFullYear()} {brand.name} · Ilustrasi:{' '}
                <a
                    href="https://commons.wikimedia.org/wiki/File:Triceratops_and_Tyrannosaurus_by_Knight.jpg"
                    target="_blank"
                    rel="noreferrer"
                    className="underline underline-offset-2 hover:text-white"
                >
                    Charles R. Knight
                </a>
                ,{' '}
                <a href="https://commons.wikimedia.org/wiki/File:Chicxulub_impact_-_artist_impression.jpg" target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-white">
                    Don Davis / NASA
                </a>{' '}
                &amp;{' '}
                <a
                    href="https://commons.wikimedia.org/wiki/File:%27Eruption%27_by_D._Howard_Hitchcock,_1899.jpg"
                    target="_blank"
                    rel="noreferrer"
                    className="underline underline-offset-2 hover:text-white"
                >
                    D. Howard Hitchcock
                </a>
            </p>
        </div>
    );
}
