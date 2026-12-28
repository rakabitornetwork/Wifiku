import { type CSSProperties, useEffect, useMemo, useState } from 'react';

import { useLandingScene } from '@/Components/landing/hero3d/useLandingScene';
import { useBox } from '@/Components/landing/useBox';
import { cn } from '@/lib/utils';

import { type Fit, fitTunnel, pathPoint, type Place, RING_RADIUS, screenOf, worldOf } from './tunnel3d/layout';
import { protocolLabel, SERVICES } from './tunnel3d/story';
import { TunnelStill } from './tunnel3d/TunnelStill';

const loadTunnelScene = () => import('./tunnel3d/tunnelScene').then(({ createTunnelScene }) => createTunnelScene);

/** Router yang menyambung keluar hanya diceritakan sekali, jadi tunggu sampai sebagian besar gambarnya terlihat. */
const INTRO_SHARE = 0.7;

const PLACES: { place: Place; title: string; detail: string }[] = [
    { place: 'laptop', title: 'Anda', detail: 'dari mana saja' },
    { place: 'server', title: 'Server VPN', detail: 'IP publik' },
    { place: 'router', title: 'Router MikroTik', detail: 'tanpa IP publik' },
];

/** Di bawah benda bila susunannya mendatar, di kanannya bila tegak. */
function placeStyle(fit: Fit, place: Place): CSSProperties {
    const [x, , z] = worldOf(place, fit.isVertical);

    return fit.isVertical ? screenOf(fit, [x + 0.95, 0.5, z]) : screenOf(fit, [x, 0, z + 0.6]);
}

function tunnelStyle(fit: Fit): CSSProperties {
    const [x, y, z] = pathPoint('tunnel', 0.5, fit.isVertical);

    return fit.isVertical ? screenOf(fit, [x + RING_RADIUS + 0.2, y, z]) : screenOf(fit, [x, y + RING_RADIUS + 0.2, z]);
}

/** Jalur laptop → server VPN → router lewat terowongan cahaya. */
export function TunnelHero({ protocols }: { protocols: string[] }) {
    const [boxRef, box] = useBox();
    const { containerRef, scene, isReady } = useLandingScene(loadTunnelScene, '300px', INTRO_SHARE);
    const [service, setService] = useState<number | null>(null);
    const fit = useMemo(() => (box ? fitTunnel(box) : null), [box]);
    const label = protocolLabel(protocols);

    useEffect(() => {
        scene?.onService(setService);

        return () => setService(null);
    }, [scene]);

    return (
        <div className="mt-8">
            <p className="sr-only">
                Router MikroTik Anda menyambung keluar ke server VPN kami lewat {protocols.join(' atau ') || label}. Dari mana saja, Anda membuka {SERVICES.join(', ')} router itu melalui server, tanpa IP publik di sisi router.
            </p>
            <div aria-hidden="true">
                <div ref={boxRef} className="pointer-events-none relative aspect-[3/4] w-full overflow-hidden sm:aspect-[5/2]">
                    {fit && !isReady && <TunnelStill fit={fit} />}
                    <div ref={containerRef} className={cn('absolute inset-0 overflow-hidden', !isReady && 'opacity-0')} />
                    {fit && (
                        <>
                            {PLACES.map(({ place, title, detail }) => (
                                <span key={place} style={placeStyle(fit, place)} className={cn('absolute w-max leading-tight', fit.isVertical ? '-translate-y-1/2 text-left' : '-translate-x-1/2 text-center')}>
                                    <span className="block text-sm font-semibold">{title}</span>
                                    <span className="block text-xs text-muted-foreground">{detail}</span>
                                </span>
                            ))}
                            <span
                                style={tunnelStyle(fit)}
                                className={cn('absolute w-max rounded-full border bg-card px-2.5 py-0.5 text-xs font-semibold text-primary shadow-xs', fit.isVertical ? '-translate-y-1/2' : '-translate-x-1/2 -translate-y-full')}
                            >
                                {label}
                            </span>
                        </>
                    )}
                </div>
                <ul className="mt-4 flex flex-wrap justify-center gap-2">
                    {SERVICES.map((name, index) => (
                        <li key={name} data-active={index === service} className={cn('rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground transition-colors duration-300', index === service && 'border-primary bg-primary text-primary-foreground')}>
                            {name}
                        </li>
                    ))}
                </ul>
            </div>
        </div>
    );
}
