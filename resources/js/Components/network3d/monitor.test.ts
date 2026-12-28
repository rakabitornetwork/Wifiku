import assert from 'node:assert/strict';
import { test } from 'node:test';

import { layoutNetwork } from './layout.ts';
import { freshness, nextStop, tourStops } from './monitor.ts';
import type { NetworkCustomer, NetworkRouter } from './types.ts';

const network = (id: number): NetworkRouter => ({ id, name: `Router ${id}`, status: 'online' });
const customer = (id: number, router_id: number | null): NetworkCustomer => ({ id, status: 'active', online: true, router_id, odp_id: null });
const islands = layoutNetwork([1, 2, 3, 4].map(network), [], [customer(1, 1), customer(2, 2), customer(3, 3)]);

test('tur normal: seluruh jaringan lalu tiap router yang punya pelanggan', () => {
    assert.deepEqual(tourStops(islands, new Set()), [undefined, 1, 2, 3]);
});

test('router bermasalah dikunjungi lagi setelah setiap persinggahan lain', () => {
    assert.deepEqual(tourStops(islands, new Set([2])), [undefined, 2, 1, 2, 3, 2]);
});

test('router bermasalah tetap dikunjungi walau tidak punya pelanggan', () => {
    assert.deepEqual(tourStops(islands, new Set([4])), [undefined, 4, 1, 4, 2, 4, 3, 4]);
});

test('id masalah yang routernya tidak ada diabaikan', () => {
    assert.deepEqual(tourStops(islands, new Set([99])), [undefined, 1, 2, 3]);
});

for (const troubled of [[1, 3], [1, 2, 3], [1, 2, 3, 4]]) {
    test(`masalah di router ${troubled.join(', ')}: semua dikunjungi dan tidak ada persinggahan kembar berurutan`, () => {
        const stops = tourStops(islands, new Set(troubled));
        [undefined, 1, 2, 3, ...troubled].forEach((stop) => assert.ok(stops.includes(stop)));
        stops.forEach((stop, index) => assert.notEqual(stop, stops[(index + 1) % stops.length]));
    });
}

test('pelanggan tanpa router ikut dikunjungi', () => {
    assert.deepEqual(tourStops(layoutNetwork([network(1)], [], [customer(1, 1), customer(2, null)]), new Set()), [undefined, 1, null]);
});

test('persinggahan berikutnya berputar, dan aman saat daftar berubah', () => {
    const stops = [undefined, 1, 2, 3];
    assert.equal(nextStop(stops, 3).stop, undefined);
    assert.equal(nextStop(stops, 1).stop, 2);
    assert.deepEqual(nextStop([undefined, 2, 1, 2, 3, 2], 2, 3), { stop: 3, index: 4 });
    assert.deepEqual(nextStop(stops, 77, 5), { stop: undefined, index: 0 });
});

test('data macet dinilai dari waktu server dan waktu berjalan, bukan jam TV', () => {
    const generatedAt = '2026-12-28T13:45:00+00:00';
    const minutesBefore = (minutes: number) => new Date(Date.parse(generatedAt) - minutes * 60_000).toISOString();
    assert.equal(freshness({ sinceReceivedMs: 179_000, generatedAt, lastRouterCheckAt: minutesBefore(5) }), 'ok');
    assert.equal(freshness({ sinceReceivedMs: 181_000, generatedAt, lastRouterCheckAt: minutesBefore(5) }), 'no-data');
    assert.equal(freshness({ sinceReceivedMs: 0, generatedAt, lastRouterCheckAt: minutesBefore(16) }), 'checks-stopped');
    assert.equal(freshness({ sinceReceivedMs: 0, generatedAt, lastRouterCheckAt: null }), 'ok');
});
