import type { NetworkCustomer, NetworkOdp, NetworkRouter } from './types';

export type HouseState = 'online' | 'offline' | 'isolated' | 'unknown';

export interface HouseSpot {
    customer: NetworkCustomer;
    x: number;
    z: number;
}

/** Rumah-rumah satu ODP; `odp` null berarti belum punya ODP. x/z adalah titik tengah kelompok. */
export interface Group {
    odp: NetworkOdp | null;
    x: number;
    z: number;
    width: number;
    depth: number;
    houses: HouseSpot[];
}

export interface Island {
    router: NetworkRouter | null;
    x: number;
    z: number;
    width: number;
    depth: number;
    groups: Group[];
    online: number;
    total: number;
}

const HOUSE_SPACING = 1.6;
/** Ruang di belakang tiap kelompok untuk tiang ODP dan labelnya. */
export const GROUP_HEADER = 1.8;
const GROUP_GAP = 1.2;
/** Ruang di belakang pulau untuk menara dan nama router. */
export const ISLAND_HEADER = 3.2;
const ISLAND_MARGIN = 1.2;
const ISLAND_GAP = 5;
const ISLAND_MIN_WIDTH = 7;

export function houseState(customer: NetworkCustomer): HouseState {
    if (customer.status === 'isolated') {
        return 'isolated';
    }

    if (customer.online === null) {
        return 'unknown';
    }

    return customer.online ? 'online' : 'offline';
}

const byId = (a: { id: number }, b: { id: number }) => a.id - b.id;

function groupSize(count: number): { columns: number; width: number; depth: number } {
    const columns = Math.ceil(Math.sqrt(count * 1.4));

    return { columns, width: columns * HOUSE_SPACING, depth: Math.ceil(count / columns) * HOUSE_SPACING + GROUP_HEADER };
}

function layoutIsland(router: NetworkRouter | null, members: NetworkCustomer[], odps: NetworkOdp[]): Island {
    const known = new Set(odps.map((odp) => odp.id));
    const buckets = [...odps, null]
        .map((odp) => ({ odp, customers: members.filter((customer) => (odp ? customer.odp_id === odp.id : customer.odp_id === null || !known.has(customer.odp_id))) }))
        .filter((bucket) => bucket.customers.length > 0)
        .map((bucket) => ({ ...bucket, ...groupSize(bucket.customers.length) }));

    // Kelompok diisi baris demi baris sampai lebar yang membuat pulau hampir persegi.
    const area = buckets.reduce((sum, bucket) => sum + (bucket.width + GROUP_GAP) * (bucket.depth + GROUP_GAP), 0);
    const rowLimit = Math.max(Math.sqrt(area) * 1.15, ...buckets.map((bucket) => bucket.width));
    let left = 0;
    let back = 0;
    let rowDepth = 0;
    let usedWidth = 0;
    const placed = buckets.map((bucket) => {
        if (left > 0 && left + bucket.width > rowLimit) {
            back += rowDepth + GROUP_GAP;
            left = 0;
            rowDepth = 0;
        }
        const spot = { ...bucket, left, back };
        left += bucket.width + GROUP_GAP;
        rowDepth = Math.max(rowDepth, bucket.depth);
        usedWidth = Math.max(usedWidth, spot.left + bucket.width);

        return spot;
    });

    const width = Math.max(ISLAND_MIN_WIDTH, usedWidth + ISLAND_MARGIN * 2);
    const depth = ISLAND_HEADER + back + rowDepth + ISLAND_MARGIN * 2;
    const originX = -usedWidth / 2;
    const originZ = -depth / 2 + ISLAND_MARGIN + ISLAND_HEADER;

    return {
        router,
        x: 0,
        z: 0,
        width,
        depth,
        online: members.filter((customer) => houseState(customer) === 'online').length,
        total: members.length,
        groups: placed.map((group) => ({
            odp: group.odp,
            x: originX + group.left + group.width / 2,
            z: originZ + group.back + group.depth / 2,
            width: group.width,
            depth: group.depth,
            houses: group.customers.map((customer, index) => ({
                customer,
                x: originX + group.left + ((index % group.columns) + 0.5) * HOUSE_SPACING,
                z: originZ + group.back + GROUP_HEADER + (Math.floor(index / group.columns) + 0.5) * HOUSE_SPACING,
            })),
        })),
    };
}

/** Denah skematis: satu pulau per router, paling banyak `columns` pulau sebaris. Hanya bergantung pada id, jadi rumah tidak berpindah saat statusnya berubah. */
export function layoutNetwork(routers: NetworkRouter[], odps: NetworkOdp[], customers: NetworkCustomer[], columns = Infinity): Island[] {
    const sortedOdps = [...odps].sort(byId);
    const sortedCustomers = [...customers].sort(byId);
    const known = new Set(routers.map((router) => router.id));
    const islands = [...routers].sort(byId).map((router) => layoutIsland(router, sortedCustomers.filter((customer) => customer.router_id === router.id), sortedOdps));
    const strays = sortedCustomers.filter((customer) => customer.router_id === null || !known.has(customer.router_id));

    if (strays.length > 0) {
        islands.push(layoutIsland(null, strays, sortedOdps));
    }

    const rows: Island[][] = [];
    islands.forEach((island, index) => {
        if (index % columns === 0) {
            rows.push([]);
        }
        rows[rows.length - 1].push(island);
    });

    const span = (sizes: number[]) => sizes.reduce((sum, size) => sum + size, 0) + ISLAND_GAP * Math.max(0, sizes.length - 1);
    const rowDepths = rows.map((row) => Math.max(...row.map((island) => island.depth)));
    let back = -span(rowDepths) / 2;

    return rows.flatMap((row, index) => {
        const z = back + rowDepths[index] / 2;
        let left = -span(row.map((island) => island.width)) / 2;
        back += rowDepths[index] + ISLAND_GAP;

        return row.map((island) => {
            const x = left + island.width / 2;
            left += island.width + ISLAND_GAP;

            return moveIsland(island, x, z);
        });
    });
}

function moveIsland(island: Island, x: number, z: number): Island {
    const shift = <T extends { x: number; z: number }>(item: T): T => ({ ...item, x: item.x + x, z: item.z + z });

    return { ...shift(island), groups: island.groups.map((group) => ({ ...shift(group), houses: group.houses.map(shift) })) };
}
