import assert from 'node:assert/strict';
import { test } from 'node:test';

import { coinStack, DROP_TOTAL_SECONDS, dropOffset, HOP_TOTAL_SECONDS, hopOffset } from './coins.ts';

const heightOf = (share: number) => coinStack(share).reduce((sum, coin) => sum + coin.thickness, 0);

test('tinggi tumpukan tepat sebanding dengan nilainya', () => {
    for (const share of [0, 0.004, 0.1, 0.25, 1 / 3, 0.3, 0.999, 1]) {
        assert.ok(Math.abs(heightOf(share) - share) < 1e-6, `bagian ${share}`);
    }

    assert.equal(coinStack(0).length, 0);
    assert.equal(coinStack(0.3).length, 3);
    assert.equal(coinStack(1).length, 10);
    assert.equal(heightOf(1.5), heightOf(1));
});

test('semua koin sudah mendarat dan berhenti melompat di akhir animasi', () => {
    assert.equal(dropOffset(0, 1, 0), null);
    assert.equal(dropOffset(0, 0, 0), 1);

    for (let stack = 0; stack < 3; stack++) {
        for (let coin = 0; coin < 10; coin++) {
            assert.equal(dropOffset(DROP_TOTAL_SECONDS + 0.001, stack, coin), 0);
            assert.equal(hopOffset(HOP_TOTAL_SECONDS + 0.001, stack, coin), 0);
        }
    }
});
