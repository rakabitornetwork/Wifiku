import assert from 'node:assert/strict';
import { test } from 'node:test';

import type { Plan } from '../types';
import { advancePulses, downloadTime, flow, initialPlan, type Pulses, seedPulses, speedPlans } from './speed.ts';

const plan = (name: string, download_mbps: number | null, highlight = false): Plan => ({ name, price: 1, speed: download_mbps === null ? null : `${download_mbps} Mbps`, download_mbps, description: null, highlight });

test('waktu unduh 1 GB dibulatkan ke satuan yang mudah dibaca', () => {
    const expected: [number, string][] = [
        [7, 'sekitar 19 menit'],
        [15, 'sekitar 9 menit'],
        [25, 'sekitar 5 menit'],
        [1000, 'sekitar 8 detik'],
        [134, 'sekitar 1 menit'],
        [2, 'sekitar 1 jam 7 menit'],
        [0.512, 'sekitar 4 jam 20 menit'],
        [8000 / 3600, 'sekitar 1 jam'],
    ];
    expected.forEach(([mbps, text]) => assert.equal(downloadTime(mbps), text));

    for (let mbps = 0.5; mbps < 300; mbps += 0.1) {
        assert.doesNotMatch(downloadTime(mbps), /\b(60|0) (detik|menit)/);
    }
});

test('jumlah cahaya yang sampai sebanding dengan kecepatan, dengan batas bawah', () => {
    assert.deepEqual(flow(25, 25), { count: 8, travelSeconds: 1.2 });
    const slow = flow(7, 25);
    assert.equal(slow.count, 4);
    for (const [mbps, fastest] of [[7, 25], [15, 25], [10, 100]]) {
        const { count, travelSeconds } = flow(mbps, fastest);
        assert.ok(Math.abs(count / travelSeconds / (8 / 1.2) - mbps / fastest) < 1e-9);
    }
    assert.deepEqual(flow(1, 1000), flow(40, 1000));
});

test('hanya paket yang kecepatannya terbaca, dan minimal dua', () => {
    assert.deepEqual(speedPlans([plan('a', 7), plan('b', null)]), []);
    assert.deepEqual(speedPlans([plan('a', 7), plan('b', null), plan('c', 7)]).map(({ name }) => name), ['a', 'c']);
});

test('pilihan awal: unggulan yang terbaca, selain itu paket pertama', () => {
    assert.equal(initialPlan(speedPlans([plan('a', 7), plan('b', 15, true), plan('c', 25, true)])).name, 'b');
    assert.equal(initialPlan(speedPlans([plan('a', 7), plan('b', 15)])).name, 'a');
    assert.equal(initialPlan(speedPlans([plan('x', null, true), plan('a', 7), plan('b', 15)])).name, 'a');
});

test('cahaya yang sampai per detik mengikuti paket, dan ganti paket tidak membuatnya melompat', () => {
    const arrivals = (mbps: number) => {
        const speed = flow(mbps, 25);
        let pulses: Pulses = seedPulses(speed);
        let arrived = 0;
        for (let step = 0; step < 6000; step++) {
            const next = advancePulses(pulses, 1 / 60, speed);
            arrived += pulses.progress.filter((value) => value + pulses.rate / 60 >= 1).length;
            pulses = next;
        }
        return arrived / 100;
    };
    assert.ok(Math.abs(arrivals(25) - 8 / 1.2) < 0.2);
    assert.ok(Math.abs(arrivals(7) - (8 / 1.2) * (7 / 25)) < 0.2);

    const before = seedPulses(flow(7, 25));
    const after = advancePulses(before, 1 / 60, flow(25, 25));
    before.progress.filter((value) => value < 0.9).forEach((value) => assert.ok(after.progress.some((other) => other > value && other - value < 0.02)));
});
