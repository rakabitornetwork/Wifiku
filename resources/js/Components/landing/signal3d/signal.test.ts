import assert from 'node:assert/strict';
import { test } from 'node:test';

import { type Home, HOMES } from './homes.ts';
import { fitPlan, planPoint, spotAt } from './plan.ts';
import { bestSpot, cells, levelOf, roomAt, roomLevels, signalAt, snap, type Spot, START } from './signal.ts';

const [small, long, storeys] = HOMES;
const weak = (home: Home, router: Spot) => roomLevels(home, router).filter(({ level }) => level === 'weak').map(({ name }) => name);
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 0.05, `${actual} ≠ ${expected}`);

test('ruangan mengisi setiap lantai tanpa tumpang tindih', () => {
    for (const home of HOMES) {
        home.floors.forEach((floor, index) => {
            const area = floor.rooms.reduce((sum, room) => sum + room.width * room.depth, 0);
            near(area, home.width * home.depth);
            for (const { spot } of cells(home, START).filter(({ spot }) => spot.floor === index)) {
                const inside = floor.rooms.filter((room) => spot.x > room.x && spot.x < room.x + room.width && spot.z > room.z && spot.z < room.z + room.depth);
                assert.equal(inside.length, 1, `${home.id} ${spot.x},${spot.z}`);
            }
        });
    }
});

test('sinyal melemah karena jarak, dinding, dan lantai, tetapi tidak di celah pintu', () => {
    const open: Home = { ...long, floors: [{ rooms: [], walls: [] }, { rooms: [], walls: [] }] };
    const at = (x: number, z: number, floor = 0): Spot => ({ x, z, floor });
    near(signalAt(open, at(1, 1), at(1, 1)), -38);
    near(signalAt(open, at(1, 1), at(1, 2)), -38);
    near(signalAt(open, at(1, 1), at(1, 11)), -62);
    const walled: Home = { ...open, floors: [{ rooms: [], walls: [[0, 5, 5, 5]] }] };
    near(signalAt(walled, at(1, 1), at(1, 11)), -69);
    near(signalAt(open, at(1, 1), at(1, 1, 1)), -38 - 24 * Math.log10(3) - 18);
    // Celah pintu rumah kecil di antara x 3,8 dan 4,8.
    near(signalAt(small, at(4.25, 2.25), at(4.25, 3.25)), -38);
    // Garis tepat melewati sudut pertemuan dinding (3, 3).
    assert.ok(signalAt(small, at(2.25, 2.25), at(3.75, 3.75)) <= -38 - 24 * Math.log10(Math.hypot(1.5, 1.5)) - 7 + 0.001);
});

test('batas kuat, sedang, dan lemah', () => {
    assert.deepEqual([-60, -60.1, -70, -70.1].map(levelOf), ['strong', 'medium', 'medium', 'weak']);
});

test('ruangan lemah sesuai tabel desain', () => {
    assert.deepEqual(weak(small, START), ['Kamar belakang', 'Dapur']);
    assert.deepEqual(weak(long, START), ['Kamar 2', 'Lorong', 'Ruang makan', 'Dapur']);
    assert.deepEqual(weak(storeys, START), ['Kamar utama', 'Kamar anak', 'Ruang atas']);
    assert.deepEqual(weak(small, bestSpot(small)), []);
    assert.deepEqual(weak(long, bestSpot(long)), []);
    assert.deepEqual(weak(storeys, bestSpot(storeys)), ['Kamar utama', 'Kamar anak']);
});

test('nilai ruangan adalah median, juga bila jumlah petaknya genap', () => {
    assert.ok(weak(small, { x: 5.25, z: 1.75, floor: 0 }).includes('Kamar belakang'));
});

test('posisi terbaik dihitung sekali saja per rumah', () => {
    assert.equal(bestSpot(storeys), bestSpot(storeys));
});

test('router selalu menempel ke petak di dalam rumah', () => {
    assert.deepEqual(snap(small, { x: -3, z: 99, floor: 4 }), { x: 0.25, z: 8.75, floor: 0 });
    assert.deepEqual(snap(storeys, { x: 3.1, z: 2.6, floor: 1 }), { x: 3.25, z: 2.75, floor: 1 });
    assert.equal(roomAt(storeys, { x: 0.25, z: 0.25, floor: 1 })?.name, 'Kamar utama');
});

test('titik di layar dan petak saling cocok untuk denah 2D dan 3D, dan rumah selalu muat', () => {
    for (const home of HOMES) {
        for (const box of [{ width: 330, height: 220 }, { width: 672, height: 336 }]) {
            for (const tilted of [false, true]) {
                const fit = fitPlan(home, box, tilted);
                for (const { spot } of cells(home, START)) {
                    const { left, top } = planPoint(home, fit, spot);
                    assert.ok(left > 0 && left < box.width && top > 0 && top < box.height);
                    // Pegangan router 44 piksel tidak boleh terpotong tepi.
                    assert.ok(left >= 22 && left <= box.width - 22 && top >= 22 && top <= box.height - 22, `${home.id} ${left},${top}`);
                    assert.deepEqual(spotAt(home, fit, left, top), spot);
                }
                assert.deepEqual(spotAt(home, fit, -500, -500), START);
            }
        }
    }
});
