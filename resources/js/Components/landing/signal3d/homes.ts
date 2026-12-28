/** Ukuran dalam meter. `x` melintang dan `z` dari depan (0) ke belakang rumah. */
export type Room = { name: string; x: number; z: number; width: number; depth: number };
/** Dinding dalam yang sudah terpotong celah pintu. */
export type Wall = readonly [x1: number, z1: number, x2: number, z2: number];
export type Floor = { rooms: Room[]; walls: Wall[] };
export type Home = { id: 'kecil' | 'memanjang' | 'dua-lantai'; name: string; width: number; depth: number; floors: Floor[] };

const room = (name: string, x: number, z: number, width: number, depth: number): Room => ({ name, x, z, width, depth });

const STOREY_WALLS: Wall[] = [
    [0, 3.5, 3.8, 3.5],
    [4.8, 3.5, 6, 3.5],
    [3, 3.5, 3, 4.2],
    [3, 5.1, 3, 8],
];

export const HOMES: Home[] = [
    {
        id: 'kecil',
        name: 'Rumah kecil',
        width: 6,
        depth: 9,
        floors: [
            {
                rooms: [room('Ruang tamu', 0, 0, 6, 3), room('Kamar depan', 0, 3, 3, 3), room('Ruang keluarga', 3, 3, 3, 3), room('Kamar belakang', 0, 6, 3, 3), room('Dapur', 3, 6, 3, 3)],
                walls: [
                    [0, 3, 3.8, 3],
                    [4.8, 3, 6, 3],
                    [3, 3, 3, 4],
                    [3, 4.9, 3, 7],
                    [3, 7.9, 3, 9],
                    [0, 6, 3, 6],
                    [3, 6, 3.8, 6],
                    [4.8, 6, 6, 6],
                ],
            },
        ],
    },
    {
        id: 'memanjang',
        name: 'Rumah memanjang',
        width: 5,
        depth: 15,
        floors: [
            {
                rooms: [room('Ruang tamu', 0, 0, 5, 3.5), room('Kamar 1', 0, 3.5, 3.5, 3.5), room('Kamar 2', 0, 7, 3.5, 3.5), room('Lorong', 3.5, 3.5, 1.5, 7), room('Ruang makan', 0, 10.5, 5, 2), room('Dapur', 0, 12.5, 5, 2.5)],
                walls: [
                    [0, 3.5, 3.7, 3.5],
                    [4.6, 3.5, 5, 3.5],
                    [3.5, 3.5, 3.5, 5.8],
                    [3.5, 6.7, 3.5, 9.3],
                    [3.5, 10.2, 3.5, 10.5],
                    [0, 7, 3.5, 7],
                    [0, 10.5, 3.7, 10.5],
                    [4.6, 10.5, 5, 10.5],
                    [0, 12.5, 2, 12.5],
                    [3, 12.5, 5, 12.5],
                ],
            },
        ],
    },
    {
        id: 'dua-lantai',
        name: 'Dua lantai',
        width: 6,
        depth: 8,
        floors: [
            { rooms: [room('Ruang tamu', 0, 0, 6, 3.5), room('Kamar bawah', 0, 3.5, 3, 4.5), room('Dapur', 3, 3.5, 3, 4.5)], walls: STOREY_WALLS },
            { rooms: [room('Kamar utama', 0, 0, 6, 3.5), room('Kamar anak', 0, 3.5, 3, 4.5), room('Ruang atas', 3, 3.5, 3, 4.5)], walls: STOREY_WALLS },
        ],
    },
];
