# Simulasi Sinyal WiFi Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Pengunjung landing menggeser router di tiga contoh rumah, melihat ruangan yang lemah, lalu meminta survey lewat WhatsApp.

**Architecture:** Rumah, rumus sinyal, dan pencarian posisi terbaik adalah data dan fungsi murni. Denah SVG memuat semua fungsi; adegan three.js menampilkan keadaan yang sama lewat `useLandingScene`. Komponen React memegang satu-satunya keadaan (contoh rumah dan petak router).

**Tech Stack:** Laravel (teks), React 19, three 0.188, `node --test`, PHPUnit.

**Spec:** `docs/superpowers/specs/2026-12-28-simulasi-sinyal-design.md`

## Global Constraints

- Tanpa paket baru, migrasi, atau permintaan ke server.
- Rumus: `-38 - 24*log10(max(1, d)) - 7*dinding - 18*lantai`; tinggi lantai 3 m; kuat ≥ −60; sedang ≥ −70.
- Petak 0,5 m; pusat petak di 0,25 + 0,5·n, sehingga tidak pernah tepat di dinding.
- Tidak menampilkan dBm. Tulisan `Perkiraan untuk rumah berdinding bata, bukan hasil ukur.` selalu terlihat.
- Hero dan Cek paket tidak berubah perilakunya.
- Kerja di branch `simulasi-sinyal`; satu commit di akhir berisi kode + `public/build`.

## Review Focus

1. Garis sinyal melewati tepat sudut pertemuan dinding: dinding tetap terhitung (Task 1).
2. Jari digeser keluar denah atau dilepas di luar layar: router berhenti di petak terakhir dan tidak menempel ke jari (Task 2, 3).
3. 3D gagal di tengah pemakaian: posisi router dan contoh rumah tidak hilang (Task 3).
4. Nomor WhatsApp kosong: tombol menuju `#kontak` (Task 2).
5. Hero, Cek paket, dan simulasi aktif bersama: semuanya jalan dan bersih saat pindah halaman (Task 3).

---

### Task 1: Rumah dan rumus

**Files:** Create `resources/js/Components/landing/signal3d/homes.ts`, `signal.ts`, `signal.test.ts`

**Interfaces — Produces:**
```ts
export type Room = { name: string; x: number; z: number; width: number; depth: number };
export type Wall = readonly [x1: number, z1: number, x2: number, z2: number];
export type Floor = { rooms: Room[]; walls: Wall[] };            // dinding dalam, sudah terpotong celah pintu
export type Home = { id: 'kecil' | 'memanjang' | 'dua-lantai'; name: string; width: number; depth: number; floors: Floor[] };
export const HOMES: Home[];
export type Spot = { x: number; z: number; floor: number };
export type Level = 'strong' | 'medium' | 'weak';
export const START: Spot;                                        // { x: 0.25, z: 0.25, floor: 0 }
export function snap(home: Home, spot: Spot): Spot               // petak terdekat, dijepit di dalam rumah
export function signalAt(home: Home, router: Spot, target: Spot): number
export function levelOf(dbm: number): Level
export function cells(home: Home, router: Spot): { spot: Spot; level: Level }[]
export function roomLevels(home: Home, router: Spot): { name: string; floor: number; level: Level }[]
export function bestSpot(home: Home): Spot
```

Denah (x, z, lebar, dalam):
- `kecil` 6×9: Ruang tamu 0,0,6,3; Kamar depan 0,3,3,3; Ruang keluarga 3,3,3,3; Kamar belakang 0,6,3,3; Dapur 3,6,3,3. Dinding: 0,3–3.8,3; 4.8,3–6,3; 3,3–3,4; 3,4.9–3,7; 3,7.9–3,9; 0,6–3,6; 3,6–3.8,6; 4.8,6–6,6.
- `memanjang` 5×15: Ruang tamu 0,0,5,3.5; Kamar 1 0,3.5,3.5,3.5; Kamar 2 0,7,3.5,3.5; Lorong 3.5,3.5,1.5,7; Ruang makan 0,10.5,5,2; Dapur 0,12.5,5,2.5. Dinding: 0,3.5–3.7,3.5; 4.6,3.5–5,3.5; 3.5,3.5–3.5,5.8; 3.5,6.7–3.5,9.3; 3.5,10.2–3.5,10.5; 0,7–3.5,7; 0,10.5–3.7,10.5; 4.6,10.5–5,10.5; 0,12.5–2,12.5; 3,12.5–5,12.5.
- `dua-lantai` 6×8, dinding kedua lantai sama: 0,3.5–3.8,3.5; 4.8,3.5–6,3.5; 3,3.5–3,4.2; 3,5.1–3,8. Bawah: Ruang tamu 0,0,6,3.5; Kamar bawah 0,3.5,3,4.5; Dapur 3,3.5,3,4.5. Atas: Kamar utama, Kamar anak, Ruang atas dengan ukuran yang sama.

- [x] **Step 1: Uji yang gagal**
  - Ruangan mengisi setiap lantai penuh tanpa tumpang tindih.
  - `signalAt` tanpa dinding pada 1 m = −38, pada 10 m = −62; satu dinding mengurangi 7; satu lantai mengurangi 18; lewat celah pintu tidak dikurangi; garis tepat lewat sudut (3,3) `kecil` tetap dikurangi minimal 7.
  - `levelOf`: −60 → strong; −60.1 → medium; −70 → medium; −70.1 → weak.
  - Ruangan lemah dari `START` dan dari `bestSpot` persis seperti tabel di spec, untuk ketiga rumah.
  - `snap` menjepit nilai di luar rumah dan `floor` di luar jangkauan.
- [x] **Step 2:** `node --test resources/js/Components/landing/signal3d/signal.test.ts` → gagal, modul belum ada.
- [x] **Step 3:** Implementasi. Titik router digeser (0,013; 0,007) saat menghitung persilangan supaya garis tidak pernah tepat melewati sudut.
- [x] **Step 4:** Lolos, dan `bestSpot` ketiga rumah selesai di bawah 100 ms total.

### Task 2: Bagian landing dengan denah 2D

**Files:** Create `landing/SignalCheck.tsx`, `signal3d/SignalPlan.tsx`; Modify `app/Support/LandingContent.php` (kunci `signal`), `landing/types.ts`, `resources/js/pages/Public/Landing.tsx`; Test `tests/Feature/LandingPageTest.php`

**Interfaces — Produces:** `SignalPlan({ home, router, onMove }: { home: Home; router: Spot; onMove(spot: Spot): void })`; `sections.signal: { eyebrow; title; body; note; more_devices; button }`.

- [x] **Step 1: Uji yang gagal:** PHPUnit: `sections.signal.title` dan `note` terkirim. Browser: `#simulasi-sinyal` ada setelah `#harga`, dan tulisan perkiraan terlihat.
- [x] **Step 2:** Implementasi. Geser memakai Pointer Events dengan `setPointerCapture`; `touch-action: none` hanya pada router (area sentuh minimal 44 piksel). Hasil `aria-live` diperbarui 400 ms setelah gerakan terakhir.
- [x] **Step 3: Pemeriksaan browser** dengan `prefers-reduced-motion`, 1280 dan 390 piksel:
  - geser dengan mouse dan sentuhan, tombol arah, panah keyboard, pindah lantai, posisi terbaik;
  - daftar ruangan lemah sama dengan tabel di spec;
  - sentuh di luar router tetap menggulir halaman; lepas di luar denah menghentikan geseran;
  - pesan WhatsApp memuat nama contoh rumah; tanpa nomor → `#kontak`.

### Task 3: Adegan 3D

**Files:** Create `signal3d/signalScene.ts`; Modify `landing/SignalCheck.tsx`

**Interfaces:**
- Consumes: Task 1, `useLandingScene(load, '300px')`.
- Produces: `createSignalScene(container, options): LandingScene & { update(home: Home, router: Spot): void; onMove(handler: (spot: Spot) => void): void }`.

- [x] **Step 1:** Adegan: petak lantai sebagai satu `InstancedMesh`, dinding rendah, router, dan nama ruangan. Menggambar hanya saat ada perubahan. Geser router memakai raycast ke bidang lantai yang sedang ditempati.
- [x] **Step 2: Pemeriksaan browser**, terang dan gelap, 1280 dan 390 piksel:
  - semua pemeriksaan Task 2 diulang dengan 3D;
  - diam 2 detik → tidak ada gambar baru; di luar layar → tidak ada gambar;
  - WebGL hilang saat router sudah dipindah → denah 2D muncul dengan posisi yang sama;
  - berkas 3D diblokir → denah 2D tetap berfungsi;
  - hero 3D + Cek paket + simulasi, lalu pindah halaman → tidak ada kanvas tersisa;
  - tinggi halaman tidak berubah saat 3D muncul dan saat ganti contoh rumah.

### Task 4: Penutup

- [x] Pint, types, seluruh PHPUnit (6 bagian paralel), semua uji node, pemeriksaan browser hero dan Cek paket.
- [x] Satu reviewer terpisah untuk seluruh perubahan, lalu satu putaran perbaikan dengan uji yang gagal dulu.
- [x] `npm run build`, lalu satu commit lokal: `Simulasi sinyal WiFi di landing`.
