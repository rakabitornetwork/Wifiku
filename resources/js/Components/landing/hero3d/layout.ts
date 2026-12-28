/** Denah desa, dipakai bersama oleh adegan 3D dan gambar diamnya supaya keduanya bertumpuk pas. */
export type Point = readonly [x: number, y: number, z: number];

export const ISLAND = { radius: 5, thickness: 0.7 };
export const VIEW = { halfSize: 5.5, targetY: 1.1, yaw: Math.PI / 4, elevation: (32 * Math.PI) / 180 };
export const HOUSE = { width: 1.15, height: 0.8, roofHeight: 0.75, roofOverhang: 0.12 };
export const WINDOW = { width: 0.42, height: 0.36, centerY: 0.44 };
export const POLE_HEIGHT = 1.9;

export const TOWER = { x: -2.7, z: -2.7, height: 4.6, baseHalf: 0.5, topHalf: 0.12 };

export const ODPS: { x: number; z: number; houses: { x: number; z: number; roof: number }[] }[] = [
    {
        x: -1.4,
        z: 1.3,
        houses: [
            { x: -3.5, z: 0.2, roof: 0 },
            { x: -2.7, z: 2.7, roof: 1 },
            { x: -0.6, z: 3.5, roof: 2 },
            { x: 0.7, z: 2.2, roof: 0 },
        ],
    },
    {
        x: 1.3,
        z: -1.4,
        houses: [
            { x: 0.2, z: -3.5, roof: 2 },
            { x: 2.7, z: -2.7, roof: 0 },
            { x: 3.5, z: -0.6, roof: 1 },
            { x: 2.2, z: 0.7, roof: 2 },
        ],
    },
];

export const ROOF_COLORS = ['#6366f1', '#f97362', '#14b8a6'];

export const TREES: { x: number; z: number; scale: number }[] = [
    { x: -4.2, z: -1.4, scale: 1 },
    { x: -1.2, z: -4.1, scale: 1.1 },
    { x: -0.3, z: -0.6, scale: 0.8 },
    { x: 4.1, z: 1.5, scale: 0.9 },
    { x: 1.9, z: 3.8, scale: 1 },
    { x: 3, z: 2.8, scale: 0.75 },
    { x: -4, z: 1.7, scale: 0.75 },
];

/** Titik-titik kendali kabel: ujung ke ujung dengan sedikit lengkungan di tengah. */
export function cablePoints(from: Point, to: Point, sag: number): [Point, Point, Point] {
    return [from, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 - sag, (from[2] + to[2]) / 2], to];
}

export const towerTap: Point = [TOWER.x, TOWER.height * 0.72, TOWER.z];
export const odpTap = (odp: { x: number; z: number }): Point => [odp.x, POLE_HEIGHT, odp.z];
export const houseTap = (house: { x: number; z: number }): Point => [house.x, HOUSE.height + HOUSE.roofHeight * 0.55, house.z];
