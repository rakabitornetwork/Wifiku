import type { Home } from './homes';
import { snap, type Spot } from './signal.ts';

export type Box = { width: number; height: number };
/** Skala dan kemiringan yang membuat denah muat di kotak; dipakai bersama denah 2D, adegan 3D, label, dan pegangan router. */
export type Fit = { box: Box; scale: number; yaw: number; tilt: number; lift: number };

export const FLOOR_GAP = 1.2;
export const WALL_HEIGHT = 0.7;
export const CAMERA_ELEVATION = (50 * Math.PI) / 180;
export const CAMERA_YAW = (20 * Math.PI) / 180;
/** Ruang kosong (piksel) di sekeliling denah supaya pegangan router di pojok tidak terpotong, dan di atasnya untuk tulisan lantai. */
const PADDING = 20;
const TITLE_SPACE = 28;

/** Panjang denah di layar: depan rumah di kiri, lantai atas di sebelah kanan lantai bawah. */
export function planLength(home: Home): number {
    return home.floors.length * home.depth + (home.floors.length - 1) * FLOOR_GAP;
}

export const floorStart = (home: Home, floor: number) => floor * (home.depth + FLOOR_GAP);

export function fitPlan(home: Home, box: Box, tilted: boolean): Fit {
    const yaw = tilted ? CAMERA_YAW : 0;
    const tilt = tilted ? Math.sin(CAMERA_ELEVATION) : 1;
    const lift = tilted ? Math.cos(CAMERA_ELEVATION) : 0;
    const length = planLength(home);
    const across = length * Math.cos(yaw) + home.width * Math.sin(yaw);
    const down = (length * Math.sin(yaw) + home.width * Math.cos(yaw)) * tilt + WALL_HEIGHT * lift;
    const above = home.floors.length > 1 ? TITLE_SPACE : PADDING;
    const scale = Math.min((box.width - PADDING * 2) / across, (box.height - above * 2) / down);

    return { box, scale, yaw, tilt, lift };
}

/** Titik di layar (piksel dalam kotak) untuk sebuah tempat di rumah. */
export function planPoint(home: Home, { box, scale, yaw, tilt }: Fit, { x, z, floor }: Spot): { left: number; top: number } {
    const along = floorStart(home, floor) + z - planLength(home) / 2;
    const side = x - home.width / 2;

    return {
        left: box.width / 2 + (along * Math.cos(yaw) - side * Math.sin(yaw)) * scale,
        top: box.height / 2 + (along * Math.sin(yaw) + side * Math.cos(yaw)) * tilt * scale,
    };
}

/** Kebalikan `planPoint`: petak terdekat dari titik di layar, juga bila titiknya di luar denah. */
export function spotAt(home: Home, { box, scale, yaw, tilt }: Fit, left: number, top: number): Spot {
    const right = (left - box.width / 2) / scale;
    const down = (top - box.height / 2) / (scale * tilt);
    const along = right * Math.cos(yaw) + down * Math.sin(yaw) + planLength(home) / 2;
    const side = down * Math.cos(yaw) - right * Math.sin(yaw);
    const floor = home.floors.length > 1 && along > home.depth + FLOOR_GAP / 2 ? 1 : 0;

    return snap(home, { x: side + home.width / 2, z: along - floorStart(home, floor), floor });
}
