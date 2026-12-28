import { useEffect } from 'react';

import { cn } from '@/lib/utils';

import { ChoiceRadio } from './ChoiceRadio';
import { useLandingScene } from './hero3d/useLandingScene';
import { downloadTime, flow, type SpeedPlan } from './speed3d/speed';
import { SpeedStill } from './speed3d/SpeedStill';

const loadSpeedScene = () => import('./speed3d/speedScene').then(({ createSpeedScene }) => createSpeedScene);

/** Membandingkan kecepatan paket: aliran cahaya di kabel dan perkiraan waktu unduh. */
export function SpeedCheck({ plans, selected, onSelect }: { plans: SpeedPlan[]; selected: SpeedPlan; onSelect: (plan: SpeedPlan) => void }) {
    const { containerRef, scene, isReady } = useLandingScene(loadSpeedScene, '300px');
    const mbps = selected.download_mbps;
    const fastest = Math.max(...plans.map((plan) => plan.download_mbps));

    useEffect(() => scene?.setFlow(flow(mbps, fastest)), [scene, mbps, fastest]);

    return (
        <div className="mx-auto mt-10 max-w-2xl text-center">
            <fieldset>
                <legend className="mx-auto text-sm font-medium text-muted-foreground">Pilih kecepatan untuk melihat bedanya</legend>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                    {plans.map((plan) => (
                        <ChoiceRadio key={plan.name} group="cek-paket" title={plan.speed} detail={plan.name} checked={plan.name === selected.name} onSelect={() => onSelect(plan)} />
                    ))}
                </div>
            </fieldset>

            <div className="pointer-events-none relative mx-auto mt-4 aspect-[2/1] w-full max-w-lg" aria-hidden="true">
                <SpeedStill className={cn('transition-opacity duration-700', isReady && 'opacity-0')} />
                <div ref={containerRef} className={cn('absolute inset-0 overflow-hidden transition-opacity duration-700', !isReady && 'opacity-0')} />
            </div>

            <p aria-live="polite" aria-atomic="true" className="mt-3 text-lg">
                Unduh file 1 GB: <strong className="num">{downloadTime(mbps)}</strong>
            </p>
            <p className="mt-1 text-sm text-muted-foreground">Perkiraan pada kecepatan penuh paket. Kecepatan nyata bisa berbeda.</p>
        </div>
    );
}
