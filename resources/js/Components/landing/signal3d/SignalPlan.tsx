import { cn } from '@/lib/utils';

import type { Home } from './homes';
import { levelStyle } from './levels';
import { type Fit, planPoint } from './plan';
import { cells, type Spot } from './signal';

/** Denah 2D berwarna; hanya gambar, geseran router ditangani pegangan di atasnya. */
export function SignalPlan({ home, router, fit, className }: { home: Home; router: Spot; fit: Fit; className?: string }) {
    const { box, scale } = fit;

    return (
        <svg viewBox={`0 0 ${box.width} ${box.height}`} className={cn('size-full', className)}>
            {home.floors.map((floor, index) => {
                const corner = planPoint(home, fit, { x: 0, z: 0, floor: index });

                return (
                    <g key={index} strokeWidth={Math.max(2, scale * 0.14)} strokeLinecap="round" className="stroke-slate-500 dark:stroke-slate-400">
                        <rect x={corner.left} y={corner.top} width={home.depth * scale} height={home.width * scale} className="fill-card" />
                        {cells(home, router)
                            .filter(({ spot }) => spot.floor === index)
                            .map(({ spot, level }) => {
                                const { left, top } = planPoint(home, fit, spot);
                                const { color, size } = levelStyle(level);

                                return <rect key={`${spot.x}-${spot.z}`} x={left - (size * scale) / 2} y={top - (size * scale) / 2} width={size * scale} height={size * scale} fill={color} stroke="none" />;
                            })}
                        {floor.walls.map(([x1, z1, x2, z2]) => {
                            const from = planPoint(home, fit, { x: x1, z: z1, floor: index });
                            const to = planPoint(home, fit, { x: x2, z: z2, floor: index });

                            return <line key={`${x1}-${z1}-${x2}-${z2}`} x1={from.left} y1={from.top} x2={to.left} y2={to.top} />;
                        })}
                        <rect x={corner.left} y={corner.top} width={home.depth * scale} height={home.width * scale} fill="none" />
                    </g>
                );
            })}
        </svg>
    );
}
