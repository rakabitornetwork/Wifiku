import type { Home, Room, Wall } from './homes';

export type Spot = { x: number; z: number; floor: number };
export type Level = 'strong' | 'medium' | 'weak';
export type RoomLevel = { name: string; floor: number; level: Level };

export const CELL = 0.5;
export const START: Spot = { x: CELL / 2, z: CELL / 2, floor: 0 };

// Model umum jarak + dinding (COST 231 multi-wall) untuk WiFi 2,4 GHz.
const AT_ONE_METER = -38;
const DISTANCE_LOSS = 24;
const WALL_LOSS = 7;
const FLOOR_LOSS = 18;
const FLOOR_HEIGHT = 3;
const STRONG_FROM = -60;
const MEDIUM_FROM = -70;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const snapAxis = (value: number, length: number) => clamp(Math.floor(value / CELL) * CELL + CELL / 2, CELL / 2, length - CELL / 2);

/** Petak terdekat di dalam rumah; pusat petak tidak pernah tepat di dinding. */
export function snap(home: Home, { x, z, floor }: Spot): Spot {
    return { x: snapAxis(x, home.width), z: snapAxis(z, home.depth), floor: clamp(floor, 0, home.floors.length - 1) };
}

function crosses(ax: number, az: number, bx: number, bz: number, [cx, cz, dx, dz]: Wall): boolean {
    const side = (px: number, pz: number, qx: number, qz: number, rx: number, rz: number) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);

    return side(ax, az, bx, bz, cx, cz) * side(ax, az, bx, bz, dx, dz) < 0 && side(cx, cz, dx, dz, ax, az) * side(cx, cz, dx, dz, bx, bz) < 0;
}

/** Perkiraan kuat sinyal (dBm) di `target`; tidak untuk ditampilkan sebagai angka. */
export function signalAt(home: Home, router: Spot, target: Spot): number {
    const floors = Math.abs(router.floor - target.floor);
    const distance = Math.max(1, Math.hypot(router.x - target.x, router.z - target.z, floors * FLOOR_HEIGHT));
    // Router digeser sedikit supaya garis tidak pernah tepat melewati sudut pertemuan dinding.
    const walls = home.floors[target.floor].walls.filter((wall) => crosses(router.x + 0.013, router.z + 0.007, target.x, target.z, wall)).length;

    return AT_ONE_METER - DISTANCE_LOSS * Math.log10(distance) - WALL_LOSS * walls - FLOOR_LOSS * floors;
}

export function levelOf(dbm: number): Level {
    return dbm >= STRONG_FROM ? 'strong' : dbm >= MEDIUM_FROM ? 'medium' : 'weak';
}

function spotsIn(area: Pick<Room, 'x' | 'z' | 'width' | 'depth'>, floor: number): Spot[] {
    const spots: Spot[] = [];
    for (let z = area.z + CELL / 2; z < area.z + area.depth; z += CELL) {
        for (let x = area.x + CELL / 2; x < area.x + area.width; x += CELL) {
            spots.push({ x, z, floor });
        }
    }

    return spots;
}

export function cells(home: Home, router: Spot): { spot: Spot; level: Level }[] {
    return home.floors.flatMap((_, floor) => spotsIn({ x: 0, z: 0, width: home.width, depth: home.depth }, floor)).map((spot) => ({ spot, level: levelOf(signalAt(home, router, spot)) }));
}

/** Nilai tengah tiap ruangan, urut lantai lalu denah. */
function roomSignals(home: Home, router: Spot): { name: string; floor: number; dbm: number }[] {
    return home.floors.flatMap((floor, index) =>
        floor.rooms.map((room) => {
            const values = spotsIn(room, index)
                .map((spot) => signalAt(home, router, spot))
                .sort((a, b) => a - b);

            const middle = values.length / 2;

            return { name: room.name, floor: index, dbm: (values[Math.ceil(middle) - 1] + values[Math.floor(middle)]) / 2 };
        }),
    );
}

export function roomLevels(home: Home, router: Spot): RoomLevel[] {
    return roomSignals(home, router).map(({ name, floor, dbm }) => ({ name, floor, level: levelOf(dbm) }));
}

export function roomAt(home: Home, { x, z, floor }: Spot): Room | undefined {
    return home.floors[floor].rooms.find((room) => x > room.x && x < room.x + room.width && z > room.z && z < room.z + room.depth);
}

/** Pencariannya terasa di HP lambat, jadi hasilnya disimpan. */
const bestSpots = new Map<Home, Spot>();

/** Petak yang ruangan terburuknya paling baik; bila sama, yang rata-ratanya paling baik. */
export function bestSpot(home: Home): Spot {
    const known = bestSpots.get(home);
    if (known) {
        return known;
    }

    let best = START;
    let bestWorst = -Infinity;
    let bestMean = -Infinity;

    for (const { spot } of cells(home, START)) {
        const values = roomSignals(home, spot).map(({ dbm }) => dbm);
        const worst = Math.min(...values);
        const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
        if (worst > bestWorst || (worst === bestWorst && mean > bestMean)) {
            [best, bestWorst, bestMean] = [spot, worst, mean];
        }
    }

    bestSpots.set(home, best);

    return best;
}
