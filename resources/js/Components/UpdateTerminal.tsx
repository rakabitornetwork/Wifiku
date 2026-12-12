import { Minus, Plus, Square, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import { cn } from '@/lib/utils';

export type TerminalStep = { key: string; label: string; status: 'pending' | 'running' | 'done' | 'failed' | 'skipped'; output: string | null };

type Props = {
    open: boolean;
    status: 'idle' | 'queued' | 'running' | 'succeeded' | 'failed';
    steps: TerminalStep[];
    error?: string | null;
    user: string;
    host: string;
    onClose: () => void;
    /** Dipanggil saat proses sudah berakhir dan seluruh keluarannya selesai tercetak. */
    onSettled?: () => void;
};

/** Perintah yang dijalankan AppUpdater untuk tiap langkah (tampilan saja; eksekusi tetap di server). */
const commands: Record<string, string> = {
    preflight: 'git status --porcelain',
    pull: 'git pull --ff-only',
    composer: 'composer install --no-dev --optimize-autoloader',
    migrate: 'php artisan migrate --force',
    cache: 'php artisan optimize:clear',
    queue: 'php artisan queue:restart',
};

/** Palet Tango bawaan GNOME Terminal di Ubuntu: latar aubergine, prompt hijau/biru tebal seperti PS1 bawaan ~/.bashrc. */
const palette = { background: '#300a24', foreground: '#eeeeec', green: '#8ae234', blue: '#729fcf', red: '#ef2929', yellow: '#fce94f', gray: '#babdb6' };

const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Jeda acak antara min dan max (ms) agar ritme ketikan tidak seragam seperti mesin. */
const between = (min: number, max: number) => min + Math.random() * (max - min);

/**
 * Jeda sebelum karakter berikutnya, meniru orang mengetik: lebih lama setelah spasi dan tanda baca,
 * sesekali tersendat, dan sangat cepat untuk huruf yang berurutan.
 */
function keystrokeDelay(previous: string | undefined): number {
    if (previous === ' ') {
        return between(90, 200);
    }

    if (previous === '-' || previous === ':' || previous === '/') {
        return between(70, 150);
    }

    return Math.random() < 0.08 ? between(180, 320) : between(35, 95);
}

function Cursor({ blink }: { blink: boolean }) {
    return <span aria-hidden className={cn('inline-block h-[1.15em] w-[0.6em] translate-y-[0.2em]', blink && 'animate-terminal-blink')} style={{ backgroundColor: palette.foreground }} />;
}

function Prompt({ user, host }: { user: string; host: string }) {
    return (
        <>
            <span className="font-bold" style={{ color: palette.green }}>
                {user}@{host}
            </span>
            :<span className="font-bold" style={{ color: palette.blue }}>~/app</span>${' '}
        </>
    );
}

/** Satu baris keluaran, diwarnai seperti aslinya di terminal: lencana INFO/WARN/ERROR dan DONE/FAIL milik artisan, serta +/- pada diffstat git. */
function OutputLine({ line }: { line: string }) {
    const badge = line.match(/^(\s*)(INFO|WARN|ERROR)(\s{2}.*)$/);

    if (badge) {
        const background = { INFO: palette.blue, WARN: palette.yellow, ERROR: palette.red }[badge[2] as 'INFO' | 'WARN' | 'ERROR'];

        return (
            <>
                {badge[1]}
                <span className="font-bold" style={{ backgroundColor: background, color: palette.background }}>
                    {` ${badge[2]} `}
                </span>
                {badge[3]}
            </>
        );
    }

    const result = line.match(/^(.*)\b(DONE|FAIL)(\s*)$/);

    if (result) {
        return (
            <>
                {result[1]}
                <span className="font-bold" style={{ color: result[2] === 'DONE' ? palette.green : palette.red }}>
                    {result[2]}
                </span>
            </>
        );
    }

    const diffstat = line.match(/^(.*\|\s+\d+\s+)(\+*)(-*)$/);

    if (diffstat) {
        return (
            <>
                {diffstat[1]}
                <span style={{ color: palette.green }}>{diffstat[2]}</span>
                <span style={{ color: palette.red }}>{diffstat[3]}</span>
            </>
        );
    }

    return <>{line || ' '}</>;
}

type BlockProps = { step: TerminalStep; canStart: boolean; animate: boolean; user: string; host: string; onFinished: (key: string) => void };

/**
 * Satu perintah di terminal: prompt muncul, perintah diketik (kursor blok diam selama mengetik), Enter, lalu kursor
 * berkedip di baris kosong selama perintah berjalan dan keluarannya mengalir begitu tersedia. Perintah berikutnya baru
 * muncul setelah keluaran ini habis tercetak. Langkah yang sudah selesai saat terminal dibuka tampil langsung.
 */
function CommandBlock({ step, canStart, animate, user, host, onFinished }: BlockProps) {
    // Hasil pemeriksaan dan alasan dilewati bukan keluaran perintah asli, jadi ditulis sebagai komentar bash.
    const skipped = step.status === 'skipped';
    const text = skipped ? `# ${commands[step.key] ?? step.key} dilewati` : (commands[step.key] ?? step.key);
    const lines = step.output ? step.output.split('\n').map((line) => (skipped || (step.key === 'preflight' && step.status === 'done') ? `# ${line}` : line)) : [];

    const [animated] = useState(() => animate && !prefersReducedMotion());
    const [shown, setShown] = useState(animated ? 0 : text.length);
    const [entered, setEntered] = useState(!animated);
    const [printed, setPrinted] = useState(animated ? 0 : Number.MAX_SAFE_INTEGER);
    const finished = canStart && entered && step.status !== 'running' && printed >= lines.length;

    useEffect(() => {
        if (!animated || !canStart || entered) {
            return;
        }

        // Jeda "berpikir" sebelum huruf pertama, ketikan per huruf, lalu jeda sebelum Enter.
        const delay = shown === 0 ? between(40, 80) : shown < text.length ? keystrokeDelay(text[shown - 1]) * 0.12 : between(30, 60);
        const timer = window.setTimeout(() => (shown < text.length ? setShown(shown + 1) : setEntered(true)), delay);

        return () => window.clearTimeout(timer);
    }, [animated, canStart, entered, shown, text]);

    // Keluaran mengalir cepat per beberapa baris; yang panjang tetap selesai kurang dari setengah detik.
    useEffect(() => {
        if (!entered || printed >= lines.length) {
            return;
        }

        const timer = window.setTimeout(() => setPrinted(printed + Math.ceil(lines.length / 8)), printed === 0 ? between(20, 50) : between(4, 12));

        return () => window.clearTimeout(timer);
    }, [entered, printed, lines.length]);

    useEffect(() => {
        if (finished) {
            onFinished(step.key);
        }
    }, [finished, onFinished, step.key]);

    if (!canStart) {
        return null;
    }

    return (
        <div>
            <p className="break-all">
                <Prompt user={user} host={host} />
                {text.slice(0, shown)}
                {!entered && <Cursor blink={false} />}
            </p>
            {entered &&
                lines.slice(0, printed).map((line, index) => (
                    <p key={index} className="break-all whitespace-pre-wrap">
                        <OutputLine line={line} />
                    </p>
                ))}
            {entered && !finished && (
                <p>
                    <Cursor blink />
                </p>
            )}
        </div>
    );
}

/**
 * Popup yang meniru GNOME Terminal di Ubuntu (headerbar Yaru, latar aubergine, prompt bawaan bash) untuk
 * menampilkan progres pembaruan aplikasi. Jendelanya berukuran tetap (sekitar 24 baris, mengecil di layar pendek) dan
 * isinya menggulir di dalam, seperti terminal sungguhan, sehingga kotak tidak membesar atau bergeser tiap baris baru.
 */
export function UpdateTerminal({ open, status, steps, error, user, host, onClose, onSettled }: Props) {
    const body = useRef<HTMLDivElement>(null);
    const running = status === 'queued' || status === 'running';
    const [finished, setFinished] = useState<Record<string, boolean>>({});
    const [finishedAtOpen, setFinishedAtOpen] = useState<string[] | null>(null);
    // Langkah yang dilewati tanpa keterangan (karena langkah sebelumnya gagal) tidak pernah dijalankan, jadi tidak tampil.
    const visible = steps.filter((step) => step.status !== 'pending' && !(step.status === 'skipped' && !step.output));
    const allFinished = visible.every((step) => finished[step.key]);

    const onFinished = useCallback((key: string) => setFinished((current) => (current[key] ? current : { ...current, [key]: true })), []);

    // Catat saat dibuka langkah mana yang sudah lewat (tanpa animasi); saat ditutup mulai dari awal lagi.
    if (open && finishedAtOpen === null) {
        setFinishedAtOpen(steps.filter((step) => step.status !== 'pending' && step.status !== 'running').map((step) => step.key));
    } else if (!open && finishedAtOpen !== null) {
        setFinishedAtOpen(null);
        setFinished({});
    }

    useEffect(() => {
        if (open && !running && allFinished) {
            onSettled?.();
        }
    }, [open, running, allFinished, onSettled]);

    // Seperti terminal sungguhan: setiap keluaran baru menggulir ke baris paling bawah.
    useEffect(() => {
        body.current?.scrollTo({ top: body.current.scrollHeight });
    });

    useEffect(() => {
        if (!open) {
            return;
        }

        const onKeyDown = (event: KeyboardEvent) => event.key === 'Escape' && onClose();
        document.addEventListener('keydown', onKeyDown);

        return () => document.removeEventListener('keydown', onKeyDown);
    }, [open, onClose]);

    if (!open) {
        return null;
    }

    const title = `${user}@${host}: ~/app`;
    const windowButton = 'flex size-6 items-center justify-center rounded-full bg-white/10 text-white/90 transition hover:bg-white/20';

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label="Terminal pembaruan aplikasi" onClick={onClose}>
            <div className="animate-terminal-window flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-t-xl rounded-b-md shadow-2xl ring-1 shadow-black/70 ring-black/50" onClick={(event) => event.stopPropagation()}>
                <div className="relative flex h-11 shrink-0 items-center bg-[#303030] px-2 text-white select-none">
                    <span className="flex size-8 items-center justify-center rounded-md text-white/80" aria-hidden>
                        <Plus className="size-4" />
                    </span>
                    <p className="pointer-events-none absolute inset-x-24 truncate text-center text-[13px] font-bold">{title}</p>
                    <div className="ml-auto flex items-center gap-3 pr-1">
                        <span className={windowButton} aria-hidden>
                            <Minus className="size-3.5" />
                        </span>
                        <span className={windowButton} aria-hidden>
                            <Square className="size-3" />
                        </span>
                        <button type="button" onClick={onClose} className={windowButton} aria-label={running ? 'Sembunyikan terminal (proses tetap berjalan)' : 'Tutup terminal'} title={running ? 'Sembunyikan (proses tetap berjalan)' : 'Tutup'}>
                            <X className="size-3.5" />
                        </button>
                    </div>
                </div>

                <div
                    ref={body}
                    className="h-[27rem] max-h-[calc(85vh-2.75rem)] overflow-x-hidden overflow-y-auto overscroll-contain px-2 py-1.5 text-[14px] leading-[1.3]"
                    style={{ backgroundColor: palette.background, color: palette.foreground, fontFamily: "'Ubuntu Mono', 'DejaVu Sans Mono', 'Liberation Mono', monospace" }}
                >
                    {visible.map((step, index) => (
                        <CommandBlock key={step.key} step={step} canStart={index === 0 || Boolean(finished[visible[index - 1].key])} animate={!finishedAtOpen?.includes(step.key)} user={user} host={host} onFinished={onFinished} />
                    ))}

                    {allFinished && error && <p className="break-words">error: {error}</p>}
                    {allFinished && status === 'succeeded' && <p style={{ color: palette.gray }}># Pembaruan selesai. Halaman dimuat ulang otomatis…</p>}

                    {/* Di sela perintah kursor menunggu di baris kosong; sebelum mulai dan setelah selesai ada prompt. */}
                    {allFinished && (
                        <p>
                            {(!running || visible.length === 0) && <Prompt user={user} host={host} />}
                            <Cursor blink />
                        </p>
                    )}
                </div>
            </div>
        </div>
    );
}
