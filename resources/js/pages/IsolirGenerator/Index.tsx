import { Check, Copy, Download, ImagePlus, Monitor, RotateCcw, Smartphone, Trash2, TriangleAlert } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';

import { PageHeader } from '@/Components/PageHeader';
import { Button } from '@/Components/ui/Button';
import { Card, CardHeader } from '@/Components/ui/Card';
import { Field, Input, Textarea } from '@/Components/ui/Field';
import { buildIsolirHtml, isolirThemes, type IsolirConfig, type IsolirThemeKey } from '@/lib/isolirTemplate';
import { cn } from '@/lib/utils';

type Defaults = { company: string; logoUrl: string | null; title: string; message: string; whatsapp: string; payBaseUrl: string; hostDomain: string };

const STORAGE_KEY = 'isolir-generator:v1';

const readLogo = async (url: string): Promise<string | null> => {
    try {
        const blob = await (await fetch(url)).blob();

        return await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(String(reader.result));
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    } catch {
        return null;
    }
};

/**
 * Gambar dikecilkan dan diubah ke WebP di browser sebelum ditanam ke file HTML, supaya file tetap ringan.
 */
const compressImage = async (file: File, maxWidth: number, quality: number): Promise<string> => {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxWidth / bitmap.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    return canvas.toDataURL('image/webp', quality);
};

const formatSize = (bytes: number): string => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.round(bytes / 1024)} KB`);

const loadSaved = (): Partial<IsolirConfig> => {
    try {
        return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<IsolirConfig>;
    } catch {
        return {};
    }
};

export default function IsolirGeneratorIndex({ defaults }: { defaults: Defaults }) {
    const initial = useMemo<IsolirConfig>(
        () => ({
            theme: 'aurora',
            accent: isolirThemes.aurora.accent,
            company: defaults.company,
            logoDataUrl: null,
            heroDataUrl: null,
            heroShape: 'banner',
            bgDataUrl: null,
            bgDim: 55,
            bgBlur: 4,
            title: defaults.title,
            message: defaults.message,
            inputLabel: 'ID Pelanggan',
            buttonText: 'Lihat Tagihan & Bayar',
            whatsapp: defaults.whatsapp,
            whatsappText: 'Halo, layanan internet saya diisolir. Mohon bantuan.',
            payBaseUrl: defaults.payBaseUrl,
        }),
        [defaults],
    );

    const [config, setConfig] = useState<IsolirConfig>(initial);
    const [device, setDevice] = useState<'desktop' | 'mobile'>('mobile');
    const [copied, setCopied] = useState(false);

    useEffect(() => {
        const saved = loadSaved();
        setConfig((current) => ({ ...current, ...saved, logoDataUrl: null, heroDataUrl: null, bgDataUrl: null }));

        if (defaults.logoUrl) {
            void readLogo(defaults.logoUrl).then((logoDataUrl) => setConfig((current) => ({ ...current, logoDataUrl })));
        }
    }, [defaults.logoUrl]);

    useEffect(() => {
        try {
            const { logoDataUrl: _logo, heroDataUrl: _hero, bgDataUrl: _bg, ...rest } = config;
            localStorage.setItem(STORAGE_KEY, JSON.stringify(rest));
        } catch {
            // Penyimpanan browser tidak tersedia; pengaturan tetap berjalan tanpa diingat.
        }
    }, [config]);

    const set = <K extends keyof IsolirConfig>(key: K, value: IsolirConfig[K]) => setConfig((current) => ({ ...current, [key]: value }));
    const html = useMemo(() => buildIsolirHtml(config), [config]);
    // Iframe srcDoc mewarisi CSP halaman ini, jadi skrip pratinjau hanya berjalan bila membawa nonce yang sama.
    const previewHtml = useMemo(() => buildIsolirHtml(config, document.querySelector<HTMLScriptElement>('script[nonce]')?.nonce), [config]);
    const fileSize = useMemo(() => new Blob([html]).size, [html]);
    const [imageError, setImageError] = useState<string | null>(null);
    const heroInput = useRef<HTMLInputElement>(null);
    const bgInput = useRef<HTMLInputElement>(null);

    const pickImage = async (event: ChangeEvent<HTMLInputElement>, key: 'heroDataUrl' | 'bgDataUrl', maxWidth: number, quality: number) => {
        const file = event.target.files?.[0];
        event.target.value = '';

        if (!file) {
            return;
        }

        if (!file.type.startsWith('image/')) {
            setImageError('File harus berupa gambar (JPG, PNG, atau WebP).');

            return;
        }

        try {
            setImageError(null);
            set(key, await compressImage(file, maxWidth, quality));
        } catch {
            setImageError('Gambar tidak dapat dibaca. Coba file lain.');
        }
    };

    const pickTheme = (theme: IsolirThemeKey) => setConfig((current) => ({ ...current, theme, accent: isolirThemes[theme].accent }));

    const download = () => {
        const url = URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'index.html';
        link.click();
        URL.revokeObjectURL(url);
    };

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(html);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2000);
        } catch {
            setCopied(false);
        }
    };

    const reset = () => {
        setConfig((current) => ({ ...initial, logoDataUrl: current.logoDataUrl }));
    };

    return (
        <>
            <PageHeader
                title="Generator Halaman Isolir"
                description={`Rancang halaman isolir premium, unduh sebagai satu file HTML, lalu upload ke ${defaults.hostDomain}.`}
                actions={
                    <>
                        <Button variant="outline" onClick={reset}>
                            <RotateCcw className="size-4" /> Atur ulang
                        </Button>
                        <Button variant="outline" onClick={copy}>
                            {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? 'Tersalin' : 'Salin kode'}
                        </Button>
                        <Button variant="save" onClick={download}>
                            <Download className="size-4" /> Unduh index.html
                        </Button>
                    </>
                }
            />

            <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,26rem)_minmax(0,1fr)]">
                <div className="space-y-5">
                    <Card>
                        <CardHeader title="Tema" description="Pilih gaya dasar halaman" />
                        <div className="grid grid-cols-1 gap-2.5 p-4 sm:grid-cols-2 xl:grid-cols-1">
                            {(Object.keys(isolirThemes) as IsolirThemeKey[]).map((key) => (
                                <button
                                    key={key}
                                    type="button"
                                    onClick={() => pickTheme(key)}
                                    className={cn(
                                        'flex items-center gap-3 rounded-xl border p-3 text-left transition hover:border-primary/50',
                                        config.theme === key ? 'border-primary bg-primary/5 ring-2 ring-primary/20' : 'border-input',
                                    )}
                                >
                                    <span className="size-9 shrink-0 rounded-lg shadow-inner" style={{ background: `linear-gradient(135deg, ${isolirThemes[key].accent}, #0f172a)` }} />
                                    <span className="min-w-0">
                                        <span className="block text-sm font-semibold">{isolirThemes[key].label}</span>
                                        <span className="block truncate text-xs text-muted-foreground">{isolirThemes[key].description}</span>
                                    </span>
                                </button>
                            ))}
                        </div>
                    </Card>

                    <Card>
                        <CardHeader title="Isi halaman" />
                        <div className="space-y-4 p-4">
                            <Field label="Nama perusahaan">
                                <Input value={config.company} onChange={(event) => set('company', event.target.value)} />
                            </Field>
                            <Field label="Judul">
                                <Input value={config.title} onChange={(event) => set('title', event.target.value)} />
                            </Field>
                            <Field label="Pesan" hint="Baris baru menjadi paragraf terpisah.">
                                <Textarea rows={4} value={config.message} onChange={(event) => set('message', event.target.value)} />
                            </Field>
                            <div className="grid grid-cols-2 gap-3">
                                <Field label="Label kolom ID">
                                    <Input value={config.inputLabel} onChange={(event) => set('inputLabel', event.target.value)} />
                                </Field>
                                <Field label="Teks tombol bayar">
                                    <Input value={config.buttonText} onChange={(event) => set('buttonText', event.target.value)} />
                                </Field>
                            </div>
                            <Field label="Warna aksen">
                                <div className="flex items-center gap-3">
                                    <input type="color" value={config.accent} onChange={(event) => set('accent', event.target.value)} className="h-10 w-14 cursor-pointer rounded-lg border border-input bg-card p-1" aria-label="Warna aksen" />
                                    <Input value={config.accent} onChange={(event) => set('accent', event.target.value)} className="num" maxLength={7} />
                                </div>
                            </Field>
                        </div>
                    </Card>

                    <Card>
                        <CardHeader title="Gambar" description="Dikecilkan otomatis dan ditanam di dalam file HTML" />
                        <div className="space-y-5 p-4">
                            <div className="space-y-2.5">
                                <div className="text-xs font-semibold text-foreground/85">Gambar utama</div>
                                <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                                    {config.heroShape === 'banner' ? (
                                        <>
                                            <span className="font-semibold text-foreground">Ideal 1200 × 460 px</span> (rasio sekitar 2,6 : 1). Taruh objek utama di separuh atas, karena bagian bawah memudar dan tertutup logo.
                                        </>
                                    ) : (
                                        <>
                                            <span className="font-semibold text-foreground">Ideal 600 × 600 px</span> (persegi 1 : 1). Objek di tengah dengan ruang kosong di tepi, karena sudut terpotong lingkaran.
                                        </>
                                    )}{' '}
                                    Target 40–100 KB.
                                </p>
                                <div className="flex flex-wrap items-center gap-2">
                                    <Button variant="outline" size="sm" onClick={() => heroInput.current?.click()}>
                                        <ImagePlus className="size-4" /> {config.heroDataUrl ? 'Ganti gambar' : 'Pilih gambar'}
                                    </Button>
                                    {config.heroDataUrl && (
                                        <Button variant="remove" size="sm" onClick={() => set('heroDataUrl', null)}>
                                            <Trash2 className="size-4" /> Hapus
                                        </Button>
                                    )}
                                    <input ref={heroInput} type="file" accept="image/*" hidden onChange={(event) => void pickImage(event, 'heroDataUrl', 900, 0.8)} />
                                </div>
                                {config.heroDataUrl && (
                                    <div className="grid grid-cols-2 gap-2">
                                        {(
                                            [
                                                ['banner', 'Banner lebar'],
                                                ['round', 'Bulat di tengah'],
                                            ] as const
                                        ).map(([key, label]) => (
                                            <button
                                                key={key}
                                                type="button"
                                                onClick={() => set('heroShape', key)}
                                                className={cn('rounded-lg border px-3 py-2 text-xs font-semibold transition', config.heroShape === key ? 'border-primary bg-primary/5 text-primary' : 'border-input text-muted-foreground')}
                                            >
                                                {label}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div className="space-y-2.5">
                                <div className="text-xs font-semibold text-foreground/85">Gambar latar</div>
                                <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs leading-relaxed text-muted-foreground">
                                    <span className="font-semibold text-foreground">Ideal 1920 × 1080 px</span> (landscape 16 : 9). Di HP gambar dipotong dari tengah, jadi detail penting taruh di tengah. Pilih gambar gelap atau lembut tanpa teks. Target 100–250 KB.
                                </p>
                                <div className="flex flex-wrap items-center gap-2">
                                    <Button variant="outline" size="sm" onClick={() => bgInput.current?.click()}>
                                        <ImagePlus className="size-4" /> {config.bgDataUrl ? 'Ganti gambar' : 'Pilih gambar'}
                                    </Button>
                                    {config.bgDataUrl && (
                                        <Button variant="remove" size="sm" onClick={() => set('bgDataUrl', null)}>
                                            <Trash2 className="size-4" /> Hapus
                                        </Button>
                                    )}
                                    <input ref={bgInput} type="file" accept="image/*" hidden onChange={(event) => void pickImage(event, 'bgDataUrl', 1600, 0.72)} />
                                </div>
                                {config.bgDataUrl && (
                                    <div className="space-y-3">
                                        <Field label={`Gelapkan latar: ${config.bgDim}%`}>
                                            <input type="range" min={0} max={90} value={config.bgDim} onChange={(event) => set('bgDim', Number(event.target.value))} className="accent-[var(--primary)]" />
                                        </Field>
                                        <Field label={`Blur latar: ${config.bgBlur}px`}>
                                            <input type="range" min={0} max={24} value={config.bgBlur} onChange={(event) => set('bgBlur', Number(event.target.value))} className="accent-[var(--primary)]" />
                                        </Field>
                                    </div>
                                )}
                            </div>

                            {imageError && <p className="text-xs text-destructive">{imageError}</p>}
                            <p className="text-xs text-muted-foreground">Gambar hanya diproses di browser dan tidak diunggah ke server. Setelah halaman ditutup, gambar perlu dipilih lagi.</p>
                        </div>
                    </Card>

                    <Card>
                        <CardHeader title="Tujuan & kontak" />
                        <div className="space-y-4 p-4">
                            <Field label="Alamat halaman tagihan" hint="Kode pelanggan ditambahkan di belakang alamat ini, misalnya /IDP0001.">
                                <Input value={config.payBaseUrl} onChange={(event) => set('payBaseUrl', event.target.value)} className="num" />
                            </Field>
                            <Field label="WhatsApp CS" hint="Format 62812xxxx. Kosongkan untuk menyembunyikan tombol.">
                                <Input value={config.whatsapp} onChange={(event) => set('whatsapp', event.target.value)} inputMode="numeric" className="num" />
                            </Field>
                            <Field label="Pesan awal WhatsApp">
                                <Input value={config.whatsappText} onChange={(event) => set('whatsappText', event.target.value)} />
                            </Field>
                        </div>
                    </Card>
                </div>

                <div className="space-y-5 xl:sticky xl:top-20">
                    <Card>
                        <CardHeader
                            title="Preview langsung"
                            description={`Ukuran file: ${formatSize(fileSize)}`}
                            action={
                                <div className="flex rounded-lg border p-0.5">
                                    {(
                                        [
                                            ['mobile', Smartphone, 'HP'],
                                            ['desktop', Monitor, 'Desktop'],
                                        ] as const
                                    ).map(([key, Icon, label]) => (
                                        <button
                                            key={key}
                                            type="button"
                                            onClick={() => setDevice(key)}
                                            className={cn('flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold', device === key ? 'bg-primary text-primary-foreground' : 'text-muted-foreground')}
                                        >
                                            <Icon className="size-3.5" /> {label}
                                        </button>
                                    ))}
                                </div>
                            }
                        />
                        <div className="bg-muted/40 p-4">
                            <iframe
                                title="Preview halaman isolir"
                                srcDoc={previewHtml}
                                sandbox="allow-scripts"
                                className={cn('mx-auto block rounded-xl border bg-white shadow-lg', device === 'mobile' ? 'h-[680px] w-[380px] max-w-full' : 'h-[640px] w-full')}
                            />
                        </div>
                    </Card>

                    {fileSize > 500 * 1024 && (
                        <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-700 dark:text-amber-400">
                            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
                            <span>File sudah {formatSize(fileSize)}. Halaman bisa lambat dimuat di koneksi lemah; coba gambar yang lebih sederhana atau naikkan blur latar.</span>
                        </div>
                    )}

                    <Card>
                        <CardHeader title="Cara pakai" />
                        <ol className="list-decimal space-y-1.5 px-9 py-4 text-sm text-muted-foreground">
                            <li>
                                Unduh <span className="num font-medium text-foreground">index.html</span>, lalu upload ke root <span className="num font-medium text-foreground">{defaults.hostDomain}</span>.
                            </li>
                            <li>Arahkan pelanggan terisolir ke subdomain itu dari MikroTik (redirect/dst-nat). Tambahkan <span className="num font-medium text-foreground">?id=KODE</span> bila router dapat mengirim ID.</li>
                            <li>
                                Izinkan akses ke <span className="num font-medium text-foreground">{defaults.hostDomain}</span>, domain aplikasi, dan domain payment gateway di walled-garden / firewall.
                            </li>
                        </ol>
                    </Card>
                </div>
            </div>
        </>
    );
}
