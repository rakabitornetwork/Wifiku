import { cn } from '@/lib/utils';

import { cable, House, Pole, polygon, project, SCALE, Tree } from '../hero3d/HeroStill';
import type { Point } from '../hero3d/layout';
import { SLAB, SLAB_CORNERS, SPEED_CABLE, SPEED_HOUSE, SPEED_POLE, SPEED_TREES, SPEED_VIEW } from './layout';

const [CENTER_X, CENTER_Y] = project([0, SPEED_VIEW.targetY, 0]);
const VIEW_BOX = [CENTER_X - SPEED_VIEW.halfWidth * SCALE, CENTER_Y - SPEED_VIEW.halfHeight * SCALE, SPEED_VIEW.halfWidth * 2 * SCALE, SPEED_VIEW.halfHeight * 2 * SCALE].join(' ');
const [, , FRONT_RIGHT, FRONT_LEFT] = SLAB_CORNERS;
const lower = ([x, y, z]: Point): Point => [x, y - SLAB.thickness, z];

/** Gambar diam tiang dan rumah; tampil lebih dulu dan dipakai bila 3D tidak bisa dijalankan. */
export function SpeedStill({ className }: { className?: string }) {
    return (
        <svg viewBox={VIEW_BOX} className={cn('size-full', className)}>
            <polygon points={polygon(FRONT_LEFT, FRONT_RIGHT, lower(FRONT_RIGHT), lower(FRONT_LEFT))} className="fill-[#b98a63] dark:fill-[#4b3b52]" />
            <polygon points={polygon(...SLAB_CORNERS)} className="fill-[#86d39a] dark:fill-[#2f6b5b]" />
            {SPEED_TREES.map((tree) => (
                <Tree key={tree.x} {...tree} />
            ))}
            <Pole {...SPEED_POLE} />
            <House {...SPEED_HOUSE} />
            <path d={cable(SPEED_CABLE.from, SPEED_CABLE.to, SPEED_CABLE.sag)} fill="none" strokeWidth="3" className="stroke-indigo-500 dark:stroke-indigo-400" />
        </svg>
    );
}
