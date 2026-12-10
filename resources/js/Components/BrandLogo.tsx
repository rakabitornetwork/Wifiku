import { usePage } from '@inertiajs/react';
import { type LucideIcon, Wifi } from 'lucide-react';

import { cn } from '@/lib/utils';

type Brand = { name: string; logo: string | null };

/** Nama dan logo perusahaan yang dibagikan server ke semua halaman (Pengaturan dan menu Ilustrasi Landing). */
export function useBrand(): Brand {
    return usePage<{ brand: Brand }>().props.brand;
}

const sizes = {
    sm: { box: 'h-8', square: 'size-8', image: 'h-6 max-w-28', squareImage: 'size-6', tile: 'size-8 rounded-lg', icon: 'size-4' },
    md: { box: 'h-10', square: 'size-10', image: 'h-7 max-w-32', squareImage: 'size-7', tile: 'size-10 rounded-xl', icon: 'size-5' },
    lg: { box: 'h-14', square: 'size-14', image: 'h-10 max-w-44', squareImage: 'size-10', tile: 'size-12 rounded-2xl shadow-lg', icon: 'size-6' },
    xl: { box: 'h-20', square: 'size-20', image: 'h-14 max-w-52', squareImage: 'size-14', tile: 'size-16 rounded-2xl shadow-lg', icon: 'size-8' },
} as const;

/**
 * Tanda merek: logo perusahaan yang diunggah (tampil langsung tanpa ubin, latar transparan),
 * atau ikon bawaan bila belum ada logo. `square` memaksa ubin persegi, mis. untuk sidebar yang diciutkan.
 */
export function BrandLogo({ size = 'sm', square = false, icon: Icon = Wifi, outlined = false, className }: { size?: keyof typeof sizes; square?: boolean; icon?: LucideIcon; outlined?: boolean; className?: string }) {
    const { logo } = useBrand();
    const s = sizes[size];

    if (logo) {
        return (
            <span className={cn('flex shrink-0 items-center justify-center', square ? s.square : s.box)}>
                <span className="relative flex">
                    {/* Garis tepi: bentuk logo itu sendiri berwarna putih, 1px lebih besar di setiap sisi, di belakang gambar. */}
                    {outlined && <span aria-hidden className="absolute -inset-px bg-white" style={{ maskImage: `url("${logo}")`, maskSize: '100% 100%' }} />}
                    <img src={logo} alt="" className={cn('relative w-auto object-contain', square ? s.squareImage : s.image)} />
                </span>
            </span>
        );
    }

    return (
        <span className={cn('flex shrink-0 items-center justify-center bg-gradient-to-br from-indigo-500 to-violet-600 text-white', s.tile, className)}>
            <Icon className={s.icon} />
        </span>
    );
}

/** Logo bergaris tepi putih yang menempel di tengah tepi atas kartu; induknya harus `relative`. Posisi bisa diganti lewat `className`. */
export function FloatingLogo({ className }: { className?: string }) {
    return (
        <div className={cn('absolute top-0 left-1/2 z-10 flex -translate-x-1/2 -translate-y-1/2', className)}>
            <BrandLogo size="xl" outlined />
        </div>
    );
}
