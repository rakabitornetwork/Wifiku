import assert from 'node:assert/strict';
import { test } from 'node:test';

import { newYearSeason } from './season.ts';

test('suasana tahun baru hanya 31 Desember sampai 10 Januari menurut WIB', () => {
    const cases: [string, number | null][] = [
        ['2026-12-30T23:59:59+07:00', null],
        ['2026-12-31T00:00:00+07:00', 2027],
        ['2027-01-01T00:00:00+07:00', 2027],
        ['2027-01-10T23:59:59+07:00', 2027],
        ['2027-01-11T00:00:00+07:00', null],
        ['2027-12-31T12:00:00+07:00', 2028],
    ];

    for (const [now, expected] of cases) {
        assert.equal(newYearSeason(new Date(now)), expected, now);
    }
});
