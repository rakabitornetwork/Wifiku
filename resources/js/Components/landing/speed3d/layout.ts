import { houseTap, odpTap, type Point } from '../hero3d/layout';

/** Titik pada denah: `along` ke kanan layar, `toward` mendekati kamera (kamera melihat dari sudut 45 derajat seperti hero). */
function spot(along: number, toward: number): { x: number; z: number } {
    return { x: (along + toward) / Math.SQRT2, z: (toward - along) / Math.SQRT2 };
}

export const SPEED_VIEW = { halfWidth: 3, halfHeight: 1.5, targetY: 0.5 };
export const SLAB = { halfLength: 2.8, halfWidth: 0.95, thickness: 0.35 };
export const SPEED_POLE = spot(-2.3, 0);
export const SPEED_HOUSE = { ...spot(1.8, 0), roof: 0 };
export const SPEED_TREES = [
    { ...spot(-1.1, -0.5), scale: 0.8 },
    { ...spot(0.35, -0.55), scale: 0.65 },
];
export const SPEED_CABLE: { from: Point; to: Point; sag: number } = { from: odpTap(SPEED_POLE), to: houseTap(SPEED_HOUSE), sag: 0.2 };
/** Sudut alas searah jarum jam dari kiri belakang. */
export const SLAB_CORNERS = [
    spot(-SLAB.halfLength, -SLAB.halfWidth),
    spot(SLAB.halfLength, -SLAB.halfWidth),
    spot(SLAB.halfLength, SLAB.halfWidth),
    spot(-SLAB.halfLength, SLAB.halfWidth),
].map(({ x, z }): Point => [x, 0, z]);
