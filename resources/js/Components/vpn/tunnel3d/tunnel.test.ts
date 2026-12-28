import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fitTunnel, screenOf, worldOf } from './layout.ts';
import { momentAt, OPEN_SHARE, protocolLabel, SETTLED } from './story.ts';

const near = (actual: number | null | undefined, expected: number) => assert.ok(typeof actual === 'number' && Math.abs(actual - expected) < 1e-6, `${actual} ≠ ${expected}`);
/** Posisi paket sepanjang seluruh jalur: 0 = laptop, 1 = router. */
const position = (elapsed: number) => {
    const { packet } = momentAt(elapsed);
    assert.ok(packet);
    return packet.leg === 'open' ? packet.progress * OPEN_SHARE : OPEN_SHARE + packet.progress * (1 - OPEN_SHARE);
};

test('router menyambung dulu, terowongan menyala, baru paket berangkat', () => {
    assert.deepEqual(momentAt(0), { connect: 0, glow: 0, packet: null, service: null });
    near(momentAt(0.6).connect, 0.5);
    assert.equal(momentAt(1.6).connect, null);
    near(momentAt(1.6).glow, 0.5);
    assert.deepEqual(momentAt(2), { connect: null, glow: 1, packet: { leg: 'open', progress: 0, reply: false }, service: 0 });
    assert.deepEqual(SETTLED, { connect: null, glow: 1, packet: null, service: null });
});

test('paket pergi ke router dan kembali ke laptop tanpa melompat', () => {
    const legs: string[] = [];
    for (let elapsed = 2; elapsed < 2 + 3.2 * 5; elapsed += 1 / 60) {
        assert.ok(Math.abs(position(elapsed + 1 / 60) - position(elapsed)) < 0.05, `melompat di ${elapsed}`);
        const { packet } = momentAt(elapsed);
        const leg = `${packet?.leg}${packet?.reply ? ' balik' : ''}`;
        if (elapsed < 5.1 && legs.at(-1) !== leg) {
            legs.push(leg);
        }
    }
    assert.deepEqual(legs, ['open', 'tunnel', 'tunnel balik', 'open balik']);
    near(position(5.19), 0);
});

test('layanan bergantian tiap paket', () => {
    assert.deepEqual([2, 5.21, 8.41, 11.61, 14.81].map((elapsed) => momentAt(elapsed).service), [0, 1, 2, 3, 0]);
});

test('label terowongan mengikuti protokol yang aktif', () => {
    assert.equal(protocolLabel([]), 'VPN Tunnel');
    assert.equal(protocolLabel(['L2TP']), 'L2TP');
    assert.equal(protocolLabel(['L2TP', 'SSTP']), 'L2TP & SSTP');
});

test('semua tempat muat di kotak, mendatar di layar lebar dan tegak di HP', () => {
    for (const box of [{ width: 358, height: 448 }, { width: 288, height: 360 }, { width: 608, height: 243 }, { width: 992, height: 397 }]) {
        const fit = fitTunnel(box);
        assert.equal(fit.isVertical, box.height > box.width);
        const points = (['laptop', 'server', 'router'] as const).map((place) => screenOf(fit, worldOf(place, fit.isVertical)));
        points.forEach(({ left, top }) => assert.ok(left >= 48 && left <= box.width - 48 && top > 24 && top < box.height - 24, `${left},${top}`));
        const axis = fit.isVertical ? 'top' : 'left';
        assert.ok(points[0][axis] < points[1][axis] && points[1][axis] < points[2][axis]);
    }
});
