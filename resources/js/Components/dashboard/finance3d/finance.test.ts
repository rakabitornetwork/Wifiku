import assert from 'node:assert/strict';
import { test } from 'node:test';

import { layoutChart } from './layout.ts';

const part = (key: string, value: number) => ({ key, color: `#${key}`, value });
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} ≠ ${expected}`);
const box = { width: 646, height: 250 };

test('tinggi bagian persis sebanding dengan nilainya, termasuk yang sangat kecil', () => {
    const { bars, plot } = layoutChart(box, [{ income: [part('a', 990), part('b', 10)], expense: [part('c', 250)] }], 1000);
    near(bars[0].parts[0].height, plot * 0.99);
    near(bars[0].parts[1].height, plot * 0.01);
    near(bars[0].parts[1].y, plot * 0.99);
    near(bars[0].height, plot);
    near(bars[1].height, plot * 0.25);
});

test('tutup batang memakai warna bagian terbesar', () => {
    const { bars } = layoutChart(box, [{ income: [part('a', 90), part('b', 10)], expense: [] }], 100);
    assert.equal(bars[0].lidColor, '#a');
});

test('nilai nol tidak digambar', () => {
    assert.equal(layoutChart(box, [{ income: [part('a', 0)], expense: [part('c', 0)] }], 1).bars.length, 0);
});

test('batang tidak keluar dari kelompok bulannya di layar sempit', () => {
    const month = { income: [part('a', 1)], expense: [part('c', 1)] };
    const { bars, group, left, barWidth, depth } = layoutChart({ width: 300, height: 200 }, Array(6).fill(month), 1);
    for (const bar of bars) {
        assert.ok(bar.x >= left + group * bar.month);
        assert.ok(bar.x + barWidth + depth <= left + group * (bar.month + 1) + 1);
    }
});
