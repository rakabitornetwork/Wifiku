import { Head, Link, usePage } from '@inertiajs/react';
import { ArrowLeft, Home, SearchX } from 'lucide-react';

import { BrandLogo, useBrand } from '@/Components/BrandLogo';
import { buttonClass } from '@/Components/ui/Button';

type SharedProps = { auth: { user: { name: string } } | null };

/** Halaman 404 mandiri (tanpa sidebar) agar tampil sama untuk tamu maupun pengguna yang sudah login. */
export default function NotFound() {
    const brand = useBrand();
    const { auth } = usePage<SharedProps>().props;
    const homeHref = auth ? '/dashboard' : '/';

    return (
        <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#0b1026] px-4 py-12 text-white">
            <Head title={`Halaman tidak ditemukan · ${brand.name}`} />

            <div className="pointer-events-none absolute -top-32 -right-24 size-[28rem] rounded-full bg-indigo-500/25 blur-3xl" />
            <div className="pointer-events-none absolute -bottom-40 -left-24 size-[30rem] rounded-full bg-sky-500/20 blur-3xl" />

            <div className="relative w-full max-w-lg text-center">
                <Link href={homeHref} className="inline-flex" aria-label="Ke beranda">
                    <BrandLogo size="lg" />
                </Link>

                <div className="mt-10 rounded-2xl border border-white/10 bg-white/5 p-8 shadow-2xl backdrop-blur-md sm:p-10">
                    <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-white/10 text-indigo-200">
                        <SearchX className="size-7" />
                    </span>
                    <p className="mt-5 bg-gradient-to-br from-indigo-200 to-sky-400 bg-clip-text text-7xl font-bold tracking-tight text-transparent tabular-nums sm:text-8xl">404</p>
                    <h1 className="mt-3 text-xl font-semibold tracking-tight sm:text-2xl">Halaman tidak ditemukan</h1>
                    <p className="mt-2 text-sm text-pretty text-indigo-100/75">Alamat yang Anda buka tidak ada, sudah dipindahkan, atau datanya sudah dihapus. Periksa kembali tautannya.</p>

                    <div className="mt-8 flex flex-col justify-center gap-2 sm:flex-row">
                        <button type="button" onClick={() => window.history.back()} className={buttonClass('close')}>
                            <ArrowLeft className="size-4" /> Kembali
                        </button>
                        <Link href={homeHref} className={buttonClass('add')}>
                            <Home className="size-4" /> {auth ? 'Ke Dashboard' : 'Ke Beranda'}
                        </Link>
                    </div>
                </div>

                <p className="mt-6 text-xs text-indigo-100/50">
                    © {new Date().getFullYear()} {brand.name}
                </p>
            </div>
        </div>
    );
}
