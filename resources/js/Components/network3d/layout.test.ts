import assert from 'node:assert/strict';
import { test } from 'node:test';

import { houseState, type Island, layoutNetwork } from './layout.ts';
import type { NetworkCustomer, NetworkOdp, NetworkRouter } from './types.ts';

const customer = (id: number, extra: Partial<NetworkCustomer> = {}): NetworkCustomer => ({ id, customer_code: `C${id}`, name: `Pelanggan ${id}`, status: 'active', online: true, router_id: 1, odp_id: null, ...extra });
const network = (id: number): NetworkRouter => ({ id, name: `Router ${id}`, status: 'online' });
const odp = (id: number): NetworkOdp => ({ id, code: `ODP-${id}`, name: `ODP ${id}`, total_ports: 8, customers_count: 0, open_outages_count: 0 });
const many = (from: number, count: number, extra: Partial<NetworkCustomer>) => Array.from({ length: count }, (_, index) => customer(from + index, extra));
const spots = (islands: Island[]) => islands.flatMap((island) => island.groups.flatMap((group) => group.houses));
const positions = (islands: Island[]) => Object.fromEntries(spots(islands).map((spot) => [spot.customer.id, [spot.x, spot.z]]));

test('isolir mengalahkan status koneksi', () => {
    assert.equal(houseState(customer(1, { status: 'isolated', online: true })), 'isolated');
    assert.equal(houseState(customer(1, { online: null })), 'unknown');
    assert.equal(houseState(customer(1, { online: true })), 'online');
    assert.equal(houseState(customer(1, { online: false })), 'offline');
});

for (const [name, assign] of [
    ['tanpa ODP', () => null],
    ['di 22 ODP', (index: number) => (index % 22) + 1],
] as const) {
    test(`176 rumah ${name} tidak bertumpuk dan tetap di dalam pulau`, () => {
        const customers = many(1, 176, {}).map((row, index) => ({ ...row, odp_id: assign(index) }));
        const [island] = layoutNetwork([network(1)], Array.from({ length: 22 }, (_, index) => odp(index + 1)), customers);
        const houses = spots([island]);
        assert.equal(houses.length, 176);
        houses.forEach((a, index) => {
            assert.ok(Math.abs(a.x - island.x) <= island.width / 2 - 0.6 && Math.abs(a.z - island.z) <= island.depth / 2 - 0.6);
            houses.slice(index + 1).forEach((b) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 1.4));
        });
    });
}

test('pulau tidak saling menimpa dan router kosong tetap tampil', () => {
    const islands = layoutNetwork([1, 2, 3, 4].map(network), [], [...many(1, 49, { router_id: 1 }), ...many(100, 136, { router_id: 2 }), ...many(300, 176, { router_id: 3 })]);
    assert.deepEqual(islands.map((island) => island.total), [49, 136, 176, 0]);
    islands.slice(1).forEach((island, index) => assert.ok(island.x - island.width / 2 >= islands[index].x + islands[index].width / 2 + 1));
});

test('letak rumah tidak berubah saat status atau urutan data berubah', () => {
    const customers = [...many(1, 20, { odp_id: 1 }), ...many(21, 30, {})];
    const changed = [...customers].reverse().map((row) => ({ ...row, status: 'isolated' as const, online: false }));
    assert.deepEqual(positions(layoutNetwork([network(1)], [odp(1)], customers)), positions(layoutNetwork([network(1)], [odp(1)], changed)));
});

test('kelompok ODP lebih dulu, lalu yang belum punya ODP atau ODP-nya tidak dikenal', () => {
    const [island] = layoutNetwork([network(1)], [odp(5), odp(2)], [customer(1), customer(2, { odp_id: 5 }), customer(3, { odp_id: 2 }), customer(4, { odp_id: 99 })]);
    assert.deepEqual(island.groups.map((group) => group.odp?.id ?? null), [2, 5, null]);
    assert.deepEqual(island.groups[2].houses.map((house) => house.customer.id), [1, 4]);
});

test('pelanggan tetap di pulau routernya walau ODP-nya dipakai router lain', () => {
    const islands = layoutNetwork([network(1), network(2)], [odp(1)], [customer(1, { odp_id: 1 }), customer(2, { odp_id: 1, router_id: 2 })]);
    assert.deepEqual(islands.map((island) => island.groups[0].houses.map((house) => house.customer.id)), [[1], [2]]);
});

test('pelanggan tanpa router mendapat pulau sendiri, hanya bila ada', () => {
    assert.equal(layoutNetwork([network(1)], [], [customer(1)]).length, 1);
    const islands = layoutNetwork([network(1)], [], [customer(1), customer(2, { router_id: null })]);
    assert.equal(islands[1].router, null);
    assert.equal(islands[1].total, 1);
});

test('hitungan online tidak memasukkan pelanggan isolir', () => {
    const [island] = layoutNetwork([network(1)], [], [customer(1), customer(2, { status: 'isolated' }), customer(3, { online: false })]);
    assert.equal(island.online, 1);
    assert.equal(island.total, 3);
});

test('di layar sempit pulau disusun menurun tanpa saling menimpa', () => {
    const islands = layoutNetwork([1, 2, 3].map(network), [], [...many(1, 49, { router_id: 1 }), ...many(100, 136, { router_id: 2 })], 1);
    assert.ok(islands.every((island) => island.x === 0));
    islands.slice(1).forEach((island, index) => assert.ok(island.z - island.depth / 2 >= islands[index].z + islands[index].depth / 2 + 1));
    spots([islands[1]]).forEach((house) => assert.ok(Math.abs(house.z - islands[1].z) <= islands[1].depth / 2));
});
