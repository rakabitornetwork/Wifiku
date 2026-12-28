import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Layers, MessageCircle, Router, Sparkles, TriangleAlert } from 'lucide-react';
import { type KeyboardEvent, type PointerEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { Button, buttonClass } from '@/Components/ui/Button';
import { cn } from '@/lib/utils';

import { ChoiceRadio } from './ChoiceRadio';
import { useLandingScene } from './hero3d/useLandingScene';
import { Heading, Section } from './sections';
import { type Home, HOMES } from './signal3d/homes';
import { LEVELS } from './signal3d/levels';
import { type Box, fitPlan, planPoint, spotAt } from './signal3d/plan';
import { bestSpot, CELL, roomAt, roomLevels, snap, type Spot, START } from './signal3d/signal';
import { SignalPlan } from './signal3d/SignalPlan';
import { type Company, type Sections, waLink } from './types';

const loadSignalScene = () => import('./signal3d/signalScene').then(({ createSignalScene }) => createSignalScene);
const ANNOUNCE_DELAY_MS = 400;

/** Arah di layar: depan rumah di kiri, jadi kiri/kanan mengubah `z` dan atas/bawah mengubah `x`. */
const MOVES = [
    { key: 'ArrowLeft', label: 'Geser router ke kiri', icon: ArrowLeft, x: 0, z: -CELL },
    { key: 'ArrowUp', label: 'Geser router ke atas', icon: ArrowUp, x: -CELL, z: 0 },
    { key: 'ArrowDown', label: 'Geser router ke bawah', icon: ArrowDown, x: CELL, z: 0 },
    { key: 'ArrowRight', label: 'Geser router ke kanan', icon: ArrowRight, x: 0, z: CELL },
];

const listFormat = new Intl.ListFormat('id-ID', { type: 'conjunction' });

function useBox(): [React.RefObject<HTMLDivElement | null>, Box | null] {
    const ref = useRef<HTMLDivElement>(null);
    const [box, setBox] = useState<Box | null>(null);

    useLayoutEffect(() => {
        const element = ref.current;
        if (!element) {
            return;
        }
        const measure = () => setBox({ width: element.clientWidth, height: element.clientHeight });
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(element);

        return () => observer.disconnect();
    }, []);

    return [ref, box];
}

/** Teks yang baru berubah setelah nilainya tenang, supaya pembaca layar tidak membacakan setiap petak. */
function useSettled(text: string): string {
    const [settled, setSettled] = useState(text);

    useEffect(() => {
        const timer = window.setTimeout(() => setSettled(text), ANNOUNCE_DELAY_MS);

        return () => window.clearTimeout(timer);
    }, [text]);

    return settled;
}

export function SignalCheck({ content, company }: { content: Sections['signal']; company: Company }) {
    const [home, setHome] = useState<Home>(HOMES[0]);
    const [router, setRouter] = useState<Spot>(START);
    const [isBest, setIsBest] = useState(false);
    const [boxRef, box] = useBox();
    const { containerRef, scene, isReady } = useLandingScene(loadSignalScene, '300px');
    /** Jari yang sedang menggeser dan jaraknya dari titik router; undefined = tidak sedang digeser. */
    const grab = useRef<{ pointerId: number; x: number; y: number } | undefined>(undefined);

    useEffect(() => scene?.update(home, router), [scene, home, router]);

    const fit = useMemo(() => (box ? fitPlan(home, box, isReady) : null), [home, box, isReady]);
    const weakRooms = useMemo(() => roomLevels(home, router).filter(({ level }) => level === 'weak'), [home, router]);
    const summary = weakRooms.length > 0 ? `Sinyal lemah di: ${listFormat.format(weakRooms.map(({ name }) => name))}` : 'Tidak ada ruangan yang sinyalnya lemah.';
    const needsMore = isBest && weakRooms.length > 0;
    const announcement = useSettled(needsMore ? `${summary}. ${content.more_devices}` : summary);
    const chat = waLink(company.whatsapp, `Halo ${company.name}, saya ingin survey sinyal gratis. Rumah saya mirip contoh "${home.name}".`);
    const handle = fit && planPoint(home, fit, router);

    const move = (spot: Spot) => {
        const next = snap(home, spot);
        if (next.x !== router.x || next.z !== router.z || next.floor !== router.floor) {
            setRouter(next);
            setIsBest(false);
        }
    };

    const chooseHome = (next: Home) => {
        setHome(next);
        setRouter(START);
        setIsBest(false);
    };

    /** Posisi jari di dalam kotak denah, tetap benar walau halaman bergulir saat menggeser. */
    const pointerInBox = (event: PointerEvent) => {
        const rect = boxRef.current?.getBoundingClientRect();

        return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
    };

    const startDrag = (event: PointerEvent<HTMLButtonElement>) => {
        if (!handle || !event.isPrimary || event.button !== 0) {
            return;
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        const pointer = pointerInBox(event);
        grab.current = { pointerId: event.pointerId, x: pointer.x - handle.left, y: pointer.y - handle.top };
    };

    const drag = (event: PointerEvent<HTMLButtonElement>) => {
        if (fit && grab.current?.pointerId === event.pointerId) {
            const pointer = pointerInBox(event);
            move(spotAt(home, fit, pointer.x - grab.current.x, pointer.y - grab.current.y));
        }
    };

    const endDrag = (event: PointerEvent<HTMLButtonElement>) => {
        if (grab.current?.pointerId === event.pointerId) {
            grab.current = undefined;
        }
    };

    const handleKey = (event: KeyboardEvent) => {
        const step = MOVES.find(({ key }) => key === event.key);
        // Alt + panah milik browser (mundur/maju).
        if (step && !event.altKey && !event.ctrlKey && !event.metaKey) {
            event.preventDefault();
            move({ ...router, x: router.x + step.x, z: router.z + step.z });
        }
    };

    return (
        <Section id="simulasi-sinyal">
            <Heading eyebrow={content.eyebrow} title={content.title} body={content.body} />
            <div className="mx-auto mt-10 max-w-2xl text-center">
                <fieldset>
                    <legend className="mx-auto text-sm font-medium text-muted-foreground">Pilih yang mirip rumah Anda</legend>
                    <div className="mt-3 flex flex-wrap justify-center gap-2">
                        {HOMES.map((item) => (
                            <ChoiceRadio key={item.id} group="contoh-rumah" title={item.name} detail={`${item.width}×${item.depth} meter`} checked={item === home} onSelect={() => chooseHome(item)} />
                        ))}
                    </div>
                </fieldset>

                <div ref={boxRef} className="relative mt-5 aspect-[3/2] w-full overflow-hidden sm:aspect-[2/1]">
                    <div aria-hidden="true" className="pointer-events-none absolute inset-0">
                        {fit && !isReady && <SignalPlan home={home} router={router} fit={fit} />}
                        <div ref={containerRef} className={cn('absolute inset-0 overflow-hidden', !isReady && 'opacity-0')} />
                        {fit &&
                            home.floors.map((floor, index) => {
                                const title = planPoint(home, fit, { x: 0, z: home.depth / 2, floor: index });

                                return (
                                    <div key={index}>
                                        {home.floors.length > 1 && (
                                            <span style={{ left: title.left, top: title.top - fit.scale * fit.lift - 4 }} className="absolute -translate-x-1/2 -translate-y-full text-xs font-semibold">
                                                Lantai {index + 1}
                                            </span>
                                        )}
                                        {floor.rooms.map((room) => {
                                            const { left, top } = planPoint(home, fit, { x: room.x + room.width / 2, z: room.z + room.depth / 2, floor: index });

                                            return (
                                                <span
                                                    key={room.name}
                                                    style={{ left, top, maxWidth: room.depth * fit.scale - 4 }}
                                                    className="absolute w-max -translate-1/2 rounded bg-card/85 px-1 text-center text-[10px] leading-tight font-medium sm:text-xs"
                                                >
                                                    {room.name}
                                                </span>
                                            );
                                        })}
                                    </div>
                                );
                            })}
                    </div>
                    {handle && (
                        <button
                            type="button"
                            style={handle}
                            aria-label={`Router di ${roomAt(home, router)?.name}. Geser dengan tombol panah.`}
                            onPointerDown={startDrag}
                            onPointerMove={drag}
                            onPointerUp={endDrag}
                            onPointerCancel={endDrag}
                            onLostPointerCapture={endDrag}
                            onKeyDown={handleKey}
                            className="group absolute flex size-11 -translate-1/2 cursor-grab touch-none items-center justify-center rounded-full outline-none select-none active:cursor-grabbing"
                        >
                            <span className="flex size-8 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg ring-2 ring-white transition group-hover:scale-110 group-focus-visible:ring-4 group-focus-visible:ring-ring">
                                <Router className="size-4" />
                            </span>
                        </button>
                    )}
                </div>

                <ul className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm text-muted-foreground">
                    {LEVELS.map(({ level, label, color, size }) => (
                        <li key={level} className="flex items-center gap-1.5">
                            <span className="flex size-4 items-center justify-center">
                                <span style={{ background: color, width: `${size * 200}%`, height: `${size * 200}%` }} />
                            </span>
                            {label}
                        </li>
                    ))}
                </ul>

                <div className="mt-4 min-h-28 sm:min-h-20">
                    <p className="text-lg font-semibold text-balance">{summary}</p>
                    {needsMore && (
                        <p className="mt-1 inline-flex items-start gap-1.5 text-sm">
                            <TriangleAlert className="mt-0.5 size-4 shrink-0 text-amber-500" /> {content.more_devices}
                        </p>
                    )}
                </div>
                <p aria-live="polite" aria-atomic="true" className="sr-only">
                    {announcement}
                </p>

                <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                    <div className="flex gap-1">
                        {MOVES.map(({ key, label, icon: Icon, x, z }) => (
                            <Button key={key} variant="outline" size="icon" className="size-11" aria-label={label} onClick={() => move({ ...router, x: router.x + x, z: router.z + z })}>
                                <Icon className="size-4" />
                            </Button>
                        ))}
                    </div>
                    {home.floors.length > 1 && (
                        <Button variant="outline" className="h-11" onClick={() => move({ ...router, floor: 1 - router.floor })}>
                            <Layers className="size-4" /> Pindah lantai
                        </Button>
                    )}
                    <Button
                        variant="outline"
                        className="h-11"
                        onClick={() => {
                            setRouter(bestSpot(home));
                            setIsBest(true);
                        }}
                    >
                        <Sparkles className="size-4" /> Letakkan di posisi terbaik
                    </Button>
                </div>

                <p className="mt-5 text-sm text-muted-foreground">{content.note}</p>
                <a href={chat ?? '#kontak'} {...(chat ? { target: '_blank', rel: 'noreferrer' } : {})} className={buttonClass('primary', 'md', 'mt-4 h-12 px-6 text-base')}>
                    <MessageCircle className="size-4" /> {content.button}
                    {chat && ' lewat WhatsApp'}
                </a>
            </div>
        </Section>
    );
}
