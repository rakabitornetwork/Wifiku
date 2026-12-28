import { cn } from '@/lib/utils';

import { cablePoints, HOUSE, houseTap, ISLAND, ODPS, odpTap, type Point, POLE_HEIGHT, ROOF_COLORS, TOWER, towerTap, TREES, VIEW, WINDOW } from './layout';

const SIZE = 400;
export const SCALE = SIZE / (VIEW.halfSize * 2);
const SIN = Math.sin(VIEW.elevation);
const COS = Math.cos(VIEW.elevation);

/** Proyeksi isometrik yang sama dengan kamera adegan 3D pada posisi diam. */
export function project([x, y, z]: Point): [number, number] {
    const right = (x - z) / Math.SQRT2;
    const up = (y - VIEW.targetY) * COS - ((x + z) / Math.SQRT2) * SIN;

    return [SIZE / 2 + right * SCALE, SIZE / 2 - up * SCALE];
}

export const polygon = (...points: Point[]) => points.map((point) => project(point).map((value) => value.toFixed(1)).join(',')).join(' ');

export function cable(from: Point, to: Point, sag: number): string {
    const [start, middle, end] = cablePoints(from, to, sag).map(project);
    // Titik kendali kuadratik yang membuat kurva melewati titik tengah.
    const control = middle.map((value, axis) => 2 * value - (start[axis] + end[axis]) / 2);

    return `M${start.join(' ')} Q${control.join(' ')} ${end.join(' ')}`;
}

export function House({ x, z, roof }: { x: number; z: number; roof: number }) {
    const half = HOUSE.width / 2;
    const eave = half + HOUSE.roofOverhang;
    const { height } = HOUSE;
    const apex: Point = [x, height + HOUSE.roofHeight, z];
    const low = WINDOW.centerY - WINDOW.height / 2;
    const high = WINDOW.centerY + WINDOW.height / 2;
    const side = WINDOW.width / 2;
    const [ringX, ringY] = project(apex);

    return (
        <g>
            <polygon points={polygon([x - half, 0, z + half], [x + half, 0, z + half], [x + half, height, z + half], [x - half, height, z + half])} className="fill-white dark:fill-[#8d97c4]" />
            <polygon points={polygon([x + half, 0, z + half], [x + half, 0, z - half], [x + half, height, z - half], [x + half, height, z + half])} className="fill-slate-200 dark:fill-[#6f79a8]" />
            <polygon points={polygon([x - side, low, z + half], [x + side, low, z + half], [x + side, high, z + half], [x - side, high, z + half])} fill="#ffc94d" />
            <polygon points={polygon([x + half, low, z + side], [x + half, low, z - side], [x + half, high, z - side], [x + half, high, z + side])} fill="#ffc94d" />
            <polygon points={polygon([x - eave, height, z + eave], [x + eave, height, z + eave], apex)} fill={ROOF_COLORS[roof]} />
            <polygon points={polygon([x + eave, height, z + eave], [x + eave, height, z - eave], apex)} fill={ROOF_COLORS[roof]} className="brightness-75" />
            {[11, 18].map((radius, order) => {
                const offset = radius * Math.SQRT1_2;

                return <path key={radius} d={`M${ringX - offset} ${ringY - offset} A${radius} ${radius} 0 0 1 ${ringX + offset} ${ringY - offset}`} fill="none" strokeWidth="2.5" opacity={0.8 - order * 0.35} className="stroke-indigo-600 dark:stroke-indigo-300" />;
            })}
        </g>
    );
}

export function Tree({ x, z, scale }: { x: number; z: number; scale: number }) {
    const [centerX, bottom] = project([x, 0.35 * scale, z]);
    const [, top] = project([x, 1.45 * scale, z]);
    const radius = 0.42 * scale * SCALE;

    return <path d={`M${centerX - radius} ${bottom} Q${centerX} ${bottom + radius * 0.9} ${centerX + radius} ${bottom} L${centerX} ${top} Z`} className="fill-[#3fa66b] dark:fill-[#23745a]" />;
}

export function Pole({ x, z }: { x: number; z: number }) {
    const [centerX, bottom] = project([x, 0, z]);
    const [, top] = project([x, POLE_HEIGHT, z]);

    return (
        <g>
            <path d={`M${centerX} ${bottom} V${top}`} strokeWidth="5" className="stroke-[#8b6a4f] dark:stroke-[#5b4a5c]" />
            <rect x={centerX - 9} y={top + 4} width="18" height="17" rx="2" className="fill-slate-400 dark:fill-[#7c8bb5]" />
        </g>
    );
}

function Tower() {
    const { x, z, height, baseHalf, topHalf } = TOWER;
    const at = (level: number, side: -1 | 1): Point => {
        const half = baseHalf + (topHalf - baseHalf) * level;

        return [x + side * half, height * level, z - side * half];
    };
    const line = (from: Point, to: Point) => `M${project(from).join(' ')} L${project(to).join(' ')}`;
    const braces = [0, 0.2, 0.4, 0.6].flatMap((level) => [line(at(level, -1), at(level + 0.2, 1)), line(at(level, 1), at(level + 0.2, -1)), line(at(level + 0.2, -1), at(level + 0.2, 1))]);

    return (
        <g fill="none" className="stroke-slate-400 dark:stroke-[#7c8bb5]">
            <path d={`${line(at(0, -1), at(1, -1))} ${line(at(0, 1), at(1, 1))} ${line([x, height, z], [x, height + 0.7, z])}`} strokeWidth="3.5" />
            <path d={braces.join(' ')} strokeWidth="1.8" />
        </g>
    );
}

/** Gambar diam desa fiber: tampil lebih dulu, dan tetap dipakai saat 3D tidak bisa atau tidak perlu dijalankan. */
export function HeroStill({ className }: { className?: string }) {
    const [centerX, centerY] = project([0, 0, 0]);
    const radius = ISLAND.radius * SCALE;
    const drop = ISLAND.thickness * COS * SCALE;
    // Gambar dari belakang ke depan supaya yang dekat menutupi yang jauh.
    const objects = [
        { depth: TOWER.x + TOWER.z, node: <Tower key="tower" /> },
        ...TREES.map((tree) => ({ depth: tree.x + tree.z, node: <Tree key={`tree-${tree.x}`} {...tree} /> })),
        ...ODPS.map((odp) => ({ depth: odp.x + odp.z, node: <Pole key={`odp-${odp.x}`} x={odp.x} z={odp.z} /> })),
        ...ODPS.flatMap((odp) => odp.houses).map((house) => ({ depth: house.x + house.z, node: <House key={`house-${house.x}`} {...house} /> })),
    ].sort((a, b) => a.depth - b.depth);

    return (
        <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className={cn('size-full', className)}>
            <path d={`M${centerX - radius} ${centerY} L${centerX - radius * 0.9} ${centerY + drop} A${radius * 0.9} ${radius * 0.9 * SIN} 0 0 0 ${centerX + radius * 0.9} ${centerY + drop} L${centerX + radius} ${centerY} Z`} className="fill-[#b98a63] dark:fill-[#4b3b52]" />
            <ellipse cx={centerX} cy={centerY} rx={radius} ry={radius * SIN} className="fill-[#86d39a] dark:fill-[#2f6b5b]" />
            {objects.map(({ node }) => node)}
            <g fill="none" className="stroke-indigo-500 dark:stroke-indigo-400">
                {ODPS.map((odp) => (
                    <g key={odp.x}>
                        <path d={cable(towerTap, odpTap(odp), 0.45)} strokeWidth="3" />
                        {odp.houses.map((house) => (
                            <path key={house.x} d={cable(odpTap(odp), houseTap(house), 0.12)} strokeWidth="2" />
                        ))}
                    </g>
                ))}
            </g>
        </svg>
    );
}
