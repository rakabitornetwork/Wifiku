/** Letak dan bentuk semua benda, dipakai bersama oleh gambar diam, adegan 3D, dan label supaya ketiganya bertumpuk pas. */
export type Point = readonly [x: number, y: number, z: number];
export type Box = { width: number; height: number };
export type Place = 'laptop' | 'server' | 'router';
export type Fit = { box: Box; scale: number; isVertical: boolean; yaw: number; elevation: number; origin: { left: number; top: number } };
export type Tone = 'body' | 'dark' | 'screen' | 'light' | 'line';
export type Block = { tone: Tone; center: Point; size: Point };

export const PATH_HEIGHT = 0.55;
export const RING_RADIUS = 0.42;

const YAW = { wide: (24 * Math.PI) / 180, tall: (12 * Math.PI) / 180 };
/** Tegak dilihat lebih dari atas supaya server tidak menutupi jalur di belakangnya. */
const ELEVATION = { wide: (35 * Math.PI) / 180, tall: (54 * Math.PI) / 180 };
const RINGS = { wide: 11, tall: 7 };
/** Jarak tiap tempat dari tengah di sepanjang jalur. */
const ALONG: Record<'wide' | 'tall', Record<Place, number>> = {
    wide: { laptop: -4.6, server: -1.4, router: 4.4 },
    tall: { laptop: -4.7, server: -0.9, router: 4.2 },
};
/** Setengah ukuran benda ke arah jalur, tempat kabel dan terowongan mulai. */
const REACH: Record<'wide' | 'tall', Record<Place, number>> = {
    wide: { laptop: 0.7, server: 0.55, router: 0.65 },
    tall: { laptop: 0.55, server: 0.55, router: 0.5 },
};
/** Ruang (piksel) untuk label: di bawah benda bila mendatar, di kanan benda bila tegak. */
const PADDING = { wide: { x: 8, top: 34, bottom: 50, right: 8 }, tall: { x: 8, top: 10, bottom: 14, right: 112 } };
const OBJECT = { halfWidth: 0.85, height: 1.6, halfDepth: 0.45 };

const mode = (isVertical: boolean) => (isVertical ? 'tall' : 'wide');
const onPath = (along: number, isVertical: boolean): Point => (isVertical ? [0, PATH_HEIGHT, along] : [along, PATH_HEIGHT, 0]);

export function worldOf(place: Place, isVertical: boolean): Point {
    return onPath(ALONG[mode(isVertical)][place], isVertical);
}

function flatten([x, y, z]: Point, yaw: number, elevation: number): { right: number; down: number } {
    return { right: x * Math.cos(yaw) - z * Math.sin(yaw), down: (x * Math.sin(yaw) + z * Math.cos(yaw)) * Math.sin(elevation) - y * Math.cos(elevation) };
}

export function fitTunnel(box: Box): Fit {
    const isVertical = box.height > box.width;
    const yaw = YAW[mode(isVertical)];
    const elevation = ELEVATION[mode(isVertical)];
    const padding = PADDING[mode(isVertical)];
    const ends = (['laptop', 'server', 'router'] as const).map((place) => flatten(worldOf(place, isVertical), yaw, elevation));
    const minRight = Math.min(...ends.map(({ right }) => right)) - OBJECT.halfWidth;
    const maxRight = Math.max(...ends.map(({ right }) => right)) + OBJECT.halfWidth;
    const minDown = Math.min(...ends.map(({ down }) => down)) - (OBJECT.height - PATH_HEIGHT) * Math.cos(elevation) - OBJECT.halfDepth * Math.sin(elevation);
    const maxDown = Math.max(...ends.map(({ down }) => down)) + PATH_HEIGHT * Math.cos(elevation) + OBJECT.halfDepth * Math.sin(elevation) + 0.2;
    const width = box.width - padding.x - padding.right;
    const height = box.height - padding.top - padding.bottom;
    const scale = Math.min(width / (maxRight - minRight), height / (maxDown - minDown));

    return {
        box,
        scale,
        isVertical,
        yaw,
        elevation,
        origin: { left: padding.x + width / 2 - ((minRight + maxRight) / 2) * scale, top: padding.top + height / 2 - ((minDown + maxDown) / 2) * scale },
    };
}

/** Titik dunia → piksel di dalam kotak. */
export function screenOf({ scale, yaw, elevation, origin }: Fit, point: Point): { left: number; top: number } {
    const { right, down } = flatten(point, yaw, elevation);

    return { left: origin.left + right * scale, top: origin.top + down * scale };
}

/** Titik di jalur: ruas terbuka laptop → server, atau terowongan server → router. */
export function pathPoint(leg: 'open' | 'tunnel', progress: number, isVertical: boolean): Point {
    const along = ALONG[mode(isVertical)];
    const reach = REACH[mode(isVertical)];
    const from = leg === 'open' ? along.laptop + reach.laptop : along.server + reach.server;
    const to = leg === 'open' ? along.server - reach.server : along.router - reach.router;

    return onPath(from + (to - from) * progress, isVertical);
}

export const ringCount = (isVertical: boolean) => RINGS[mode(isVertical)];
export const ringPoint = (index: number, isVertical: boolean): Point => pathPoint('tunnel', (index + 0.5) / ringCount(isVertical), isVertical);
/** Terowongan menyala dari server ke router. */
export const isRingLit = (index: number, glow: number, isVertical: boolean) => glow * ringCount(isVertical) > index;

const SHAPES: Record<Place, [tone: Tone, center: Point, size: Point][]> = {
    laptop: [
        ['dark', [0, 0.58, -0.38], [1.3, 0.86, 0.07]],
        ['screen', [0, 0.6, -0.335], [1.14, 0.7, 0.02]],
        ['body', [0, 0.05, 0.05], [1.3, 0.1, 0.85]],
        ['dark', [0, 0.105, -0.02], [1.08, 0.01, 0.42]],
    ],
    server: [
        ['body', [0, 0.8, 0], [0.95, 1.6, 0.8]],
        ...[1.3, 0.95, 0.6, 0.25].flatMap((y): [Tone, Point, Point][] => [
            ['dark', [0, y, 0.405], [0.8, 0.24, 0.01]],
            ['light', [0.28, y, 0.415], [0.1, 0.07, 0.01]],
        ]),
    ],
    router: [
        ['dark', [-0.42, 0.75, -0.28], [0.07, 1, 0.07]],
        ['dark', [0.42, 0.75, -0.28], [0.07, 1, 0.07]],
        ['body', [0, 0.17, 0], [1.2, 0.34, 0.75]],
        ['dark', [-0.1, 0.17, 0.38], [0.8, 0.16, 0.01]],
        ['light', [0.46, 0.17, 0.38], [0.09, 0.07, 0.01]],
    ],
};

const DASHES = 9;

/** Semua kotak penyusun, urut dari belakang ke depan. */
export function blocks(isVertical: boolean): Block[] {
    const objects = (['laptop', 'server', 'router'] as const).map((place) => {
        const [x, , z] = worldOf(place, isVertical);

        return SHAPES[place].map(([tone, [dx, y, dz], size]): Block => ({ tone, center: [x + dx, y, z + dz], size }));
    });
    const dashes = Array.from({ length: DASHES }, (_, index): Block => ({ tone: 'line', center: pathPoint('open', (index + 0.5) / DASHES, isVertical), size: isVertical ? [0.06, 0.06, 0.12] : [0.12, 0.06, 0.06] }));

    return [...objects[0], ...dashes, ...objects[1], ...objects[2]];
}
