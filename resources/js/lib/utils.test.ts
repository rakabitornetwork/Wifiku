import assert from 'node:assert/strict';
import { test } from 'node:test';

import { formatElapsed } from './utils.ts';

test('lama terputus memakai jam dan hari, bukan ratusan menit', () => {
    const cases: [number, string][] = [
        [1, '1 menit'],
        [59, '59 menit'],
        [60, '1 jam'],
        [135, '2 jam 15 menit'],
        [1439, '23 jam 59 menit'],
        [1440, '1 hari'],
        [1470, '1 hari'],
        [3000, '2 hari 2 jam'],
    ];

    for (const [minutes, expected] of cases) {
        assert.equal(formatElapsed(minutes, 'menit'), expected);
    }

    assert.equal(formatElapsed(135), '2 jam 15 mnt');
});
