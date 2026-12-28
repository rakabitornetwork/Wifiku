import assert from 'node:assert/strict';
import { test } from 'node:test';

import { canRun3D, clampDelta, houseGlow, isTooSlow } from './support.ts';

const good = { reducedMotion: false, saveData: false, memoryGb: 8, cores: 8, webgl: true };

test('perangkat memadai menjalankan 3D', () => assert.equal(canRun3D(good), true));

test('sinyal yang tidak didukung browser tidak menghalangi', () => assert.equal(canRun3D({ ...good, memoryGb: undefined, cores: undefined }), true));

for (const bad of [{ reducedMotion: true }, { saveData: true }, { memoryGb: 2 }, { cores: 2 }, { webgl: false }]) {
    test(`gambar diam untuk ${JSON.stringify(bad)}`, () => assert.equal(canRun3D({ ...good, ...bad }), false));
}

test('jeda panjang tidak membuat animasi melompat', () => {
    assert.equal(clampDelta(30), 0.1);
    assert.equal(clampDelta(0.016), 0.016);
});

test('perangkat sangat lambat dinilai setelah 2 detik, tidak menunggu 60 bingkai', () => {
    assert.equal(isTooSlow(Array(12).fill(0.2)), true);
    assert.equal(isTooSlow(Array(9).fill(0.5)), false);
    assert.equal(isTooSlow(Array(12).fill(0.06)), false);
});

test('lambat dinilai dari median 60 bingkai', () => {
    assert.equal(isTooSlow(Array(60).fill(0.06)), true);
    assert.equal(isTooSlow([...Array(55).fill(0.016), ...Array(5).fill(0.5)]), false);
});

test('rumah gelap sebelum cahaya sampai, lalu menyala penuh', () => {
    assert.equal(houseGlow(0, 0), 0);
    assert.equal(houseGlow(2.5, 0), 1);
    assert.equal(houseGlow(2.5, 7), 0);
    assert.equal(houseGlow(6, 7), 1);
});
