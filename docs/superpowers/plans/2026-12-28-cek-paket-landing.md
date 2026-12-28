# Cek Paket di Landing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Pengunjung memilih kecepatan paket, lalu melihat aliran cahaya dan perkiraan waktu unduh 1 GB di atas kartu harga.

**Architecture:** Server mengirim kecepatan unduh sebagai angka. Perhitungan waktu dan gerak adalah fungsi murni. Siklus hidup 3D dari `HeroVillage` dipindah ke satu hook yang dipakai hero dan adegan baru.

**Tech Stack:** Laravel, Inertia 3, React 19, three 0.188, PHPUnit, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-28-cek-paket-landing-design.md`

## Global Constraints

- Tanpa paket baru dan tanpa migrasi.
- Isi kartu harga dan tautan WhatsApp tidak berubah.
- 1 GB = 8.000 megabit; tercepat 8 cahaya dan 1,2 detik; perbandingan terkecil 0,04; mulai memuat 300 piksel sebelum terlihat.
- Perilaku hero tidak berubah.
- Kerja di branch `cek-paket`; satu commit di akhir berisi kode + `public/build`.

## Review Focus

1. Paket tidak simetris `5M/20M`: kartu, tombol, dan waktu unduh memakai 20 Mbps (Task 1).
2. Paket unggulan kecepatannya tidak terbaca: pilihan awal pindah ke paket lain, halaman tidak error (Task 2).
3. Dua paket berkecepatan sama: keduanya bisa dipilih terpisah (Task 4).
4. Ganti paket cepat berkali-kali atau saat 3D masih dimuat: pilihan terakhir yang tampil (Task 4).
5. Hero 3D dan adegan ini aktif di halaman yang sama: keduanya jalan dan dibersihkan saat pindah halaman (Task 3, 4).

---

### Task 1: Kecepatan unduh dari server

**Files:** Modify `app/Http/Controllers/LandingController.php`, `resources/js/Components/landing/types.ts`; Test `tests/Feature/LandingPageTest.php`

**Interfaces — Produces:** `LandingController::downloadMbps(?string $rateLimit): ?float`; `plans[].download_mbps: number | null`; `speedLabel` memakai angka unduh.

- [x] **Step 1: Uji yang gagal**
  - `downloadMbps`: `'20M/20M'` → 20.0; `'5M/20M'` → 20.0; `'512k/512k'` → 0.512; `'1G/1G'` → 1000.0; `'10M'` → 10.0; `'7M/7M 10M/10M 5250K/5250K 14/14 8 875K/875K'` → 7.0; `'0/0'`, `'0M/0M'`, `'abc'`, `null` → null.
  - `speedLabel('5M/20M')` → `'20 Mbps'`; semua harapan `speedLabel` yang ada tetap.
  - `plans.0` dan `plans.1` pada uji yang ada ditambah `download_mbps` 10 dan 20.
- [x] **Step 2:** `php artisan test --compact tests/Feature/LandingPageTest.php` → gagal karena metode dan kunci belum ada.
- [x] **Step 3:** Implementasi; kedua metode berbagi satu pembaca rate limit.
- [x] **Step 4:** Jalankan lagi → lolos.

### Task 2: Fungsi murni

**Files:** Create `resources/js/Components/landing/speed3d/speed.ts`, `speed.test.ts`

**Interfaces — Produces:**
```ts
export type SpeedPlan = Plan & { download_mbps: number };
export function speedPlans(plans: Plan[]): SpeedPlan[]          // kosong bila yang terbaca < 2
export function initialPlan(plans: SpeedPlan[]): SpeedPlan
export function downloadTime(mbps: number): string              // 'sekitar 9 menit'
export function flow(mbps: number, fastest: number): { count: number; travelSeconds: number }
```

- [x] **Step 1: Uji yang gagal**
  - `downloadTime`: 7 → `sekitar 19 menit`; 15 → `sekitar 9 menit`; 25 → `sekitar 5 menit`; 1000 → `sekitar 8 detik`; 134 → `sekitar 1 menit`; 2 → `sekitar 1 jam 7 menit`; 0.512 → `sekitar 4 jam 20 menit`; tidak pernah menghasilkan `60 detik` atau `60 menit`.
  - `flow(25, 25)` → 8 cahaya, 1,2 detik; `flow(7, 25)` → 4 cahaya, sekitar 2,27 detik; `flow(1, 1000)` sama dengan `flow(40, 1000)`.
  - `speedPlans`: satu paket terbaca → `[]`; paket dengan `null` dibuang; urutan tetap.
  - `initialPlan`: unggulan pertama; tanpa unggulan → paket pertama; unggulan yang tidak terbaca → paket pertama yang terbaca.
- [x] **Step 2:** `node --test resources/js/Components/landing/speed3d/speed.test.ts` → gagal, modul belum ada.
- [x] **Step 3:** Implementasi.
- [x] **Step 4:** Jalankan lagi → lolos.

### Task 3: Hook siklus hidup 3D

**Files:** Create `resources/js/Components/landing/hero3d/useLandingScene.ts`; Modify `hero3d/HeroVillage.tsx`

**Interfaces — Produces:**
```ts
interface LandingScene { setDark(dark: boolean): void; setRunning(running: boolean): void; dispose(): void }
type SceneOptions = { dark: boolean; onReady(): void; onLost(): void };
export function useLandingScene<T extends LandingScene>(
    load: () => Promise<(container: HTMLElement, options: SceneOptions) => T>,
    options?: { nearMargin?: string },   // tanpa nilai: langsung dimuat, seperti hero sekarang
): { containerRef: RefObject<HTMLDivElement | null>; scene: T | null; isReady: boolean };
```
`load` harus fungsi tetap di tingkat modul.

- [x] **Step 1:** Jalankan `pw/check.cjs` (pemeriksaan hero yang ada) → lolos, sebagai pembanding.
- [x] **Step 2:** Pindahkan logika `HeroVillage` ke hook; dengan `nearMargin`, `import` menunggu `IntersectionObserver` ber-`rootMargin` itu.
- [x] **Step 3:** `npm run types`, build, lalu `pw/check.cjs` lagi → hasil sama.

### Task 4: Adegan dan bagian Cek paket

**Files:** Create `speed3d/speedScene.ts`, `speed3d/SpeedStill.tsx`, `landing/SpeedCheck.tsx`; Modify `landing/sections.tsx` (`Pricing`)

**Interfaces:**
- Consumes: Task 1–3.
- Produces: `createSpeedScene(container, options): LandingScene & { setFlow(flow: { count: number; travelSeconds: number }): void }`; `SpeedCheck({ plans, selected, onSelect }: { plans: SpeedPlan[]; selected: SpeedPlan; onSelect(plan: SpeedPlan): void })`.

- [x] **Step 1: Pemeriksaan browser yang gagal** (skrip di scratchpad, DB sementara, port 8766): bagian harga punya grup radio, teks `Unduh file 1 GB`, dan pilihan awal paket unggulan.
- [x] **Step 2: Adegan.** Laju menuju nilai baru dalam 0,4 detik; posisi cahaya dari fase yang ditambah tiap bingkai, bukan dari waktu total, supaya tidak melompat. Beku bila `isTooSlow`; `setFlow` saat beku menggambar satu bingkai.
- [x] **Step 3: Komponen.** `fieldset` dengan `input type="radio"` per paket (kunci nama paket), area gambar bertinggi tetap dan `aria-hidden`, hasil `aria-live="polite"`. `Pricing` menyimpan pilihan dan memberi garis tepi pada kartunya.
- [x] **Step 4: Pemeriksaan browser**, 1280 dan 390 piksel, terang dan gelap:
  - pilih tiap paket dengan mouse dan panah keyboard → waktu 19/9/5 menit dan garis tepi kartu ikut pindah;
  - cahaya per detik pada 25 Mbps lebih banyak daripada 7 Mbps;
  - `three` belum diminta sebelum digulir saat hero memakai foto; tidak menggambar saat di luar layar;
  - `prefers-reduced-motion` dan berkas adegan diblokir → gambar diam, tombol tetap berfungsi;
  - satu paket terbaca → bagian tidak tampil, kartu tetap ada; dua paket berkecepatan sama → bisa dipilih terpisah;
  - pilih cepat 10 kali saat 3D masih dimuat → pilihan terakhir yang tampil;
  - hero 3D + adegan ini lalu pindah ke `/login` → tidak ada kanvas tersisa, tidak ada error;
  - tidak ada geser ke samping dan tinggi halaman tidak berubah saat 3D muncul.

### Task 5: Penutup

- [x] Pint, types, seluruh PHPUnit (6 bagian paralel), semua uji node, `pw/check.cjs`.
- [x] Satu reviewer terpisah untuk seluruh perubahan, lalu satu putaran perbaikan dengan uji yang gagal dulu.
- [x] `npm run build`, lalu satu commit lokal: `Cek paket di landing: aliran cahaya dan waktu unduh`.
