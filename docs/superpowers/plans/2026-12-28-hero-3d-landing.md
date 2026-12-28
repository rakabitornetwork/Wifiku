# Hero 3D Landing Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Mengganti ilustrasi ungu di hero Landing dengan desa mini 3D yang memperlihatkan fiber sampai ke rumah.

**Architecture:** Gambar SVG diam selalu dirender lebih dulu. Komponen React memutuskan apakah 3D layak, lalu memuat modul adegan lewat `import()` dan memudarkan kanvas di atas SVG. Modul adegan memakai three.js murni dan tidak mengenal React; logika keputusan dan waktu dipisah sebagai fungsi murni agar bisa diuji.

**Tech Stack:** three 0.188, React 19, TypeScript, Tailwind 4, Vite 8, `node --test` (Node 26, tanpa paket uji baru).

**Spec:** `docs/superpowers/specs/2026-12-28-hero-3d-landing-design.md`

## Global Constraints

- Foto hero tetap menang; saat foto terisi, three.js tidak diunduh.
- Dependensi baru hanya `three` dan `@types/three` (dev).
- Bentuk dibuat lewat kode, tanpa unduhan model atau tekstur. CSP tidak dilonggarkan.
- Satu menara, 2 tiang ODP, 8 rumah. Tanpa zoom atau putar.
- Adegan `aria-hidden` dan `pointer-events-none`.
- Node: `export PATH=$HOME/.local/node/bin:$PATH` sebelum npm/node.
- Kebiasaan proyek: `npm run build` dulu, lalu **satu commit** berisi kode + `public/build`. Karena itu commit hanya ada di Task 3.

## Review Focus

1. Tema diganti saat 3D berjalan: adegan ikut berganti siang/malam tanpa muat ulang (Task 3).
2. Pindah halaman sebelum three.js selesai dimuat: tidak ada kanvas yatim atau error (Task 3).
3. Konteks WebGL hilang (umum di HP): kembali ke SVG, bukan kotak kosong (Task 3).
4. Tab lama disembunyikan lalu dibuka: animasi lanjut tanpa melompat (Task 1, `clampDelta`).
5. HP lolos pemeriksaan awal tetapi patah-patah: animasi berhenti pada bingkai terakhir (Task 1, `isTooSlow`).

## File Structure

Semua di `resources/js/Components/landing/hero3d/`:

| File | Tanggung jawab |
|---|---|
| `support.ts` | Fungsi murni: kelayakan perangkat, batas waktu, alur cahaya |
| `support.test.ts` | Uji `support.ts` |
| `heroScene.ts` | Adegan three.js; satu-satunya file yang mengimpor `three` |
| `HeroStill.tsx` | Gambar SVG diam |
| `HeroVillage.tsx` | Menghubungkan SVG, kelayakan, dan adegan |

---

### Task 1: Logika kelayakan dan waktu

**Files:** Create `support.ts`, `support.test.ts`

**Interfaces — Produces:**
```ts
export interface DeviceSignals { reducedMotion: boolean; saveData: boolean; memoryGb?: number; cores?: number; webgl: boolean }
export function canRun3D(signals: DeviceSignals): boolean
export function readDeviceSignals(): DeviceSignals
export function clampDelta(seconds: number): number
export function isTooSlow(frameSeconds: number[]): boolean
export function houseGlow(elapsed: number, houseIndex: number): number
```

- [x] **Step 1: Tulis uji yang gagal** (`node:test`, `node:assert/strict`, impor `./support.ts`)

```ts
const good = { reducedMotion: false, saveData: false, memoryGb: 8, cores: 8, webgl: true };
test('perangkat memadai menjalankan 3D', () => assert.equal(canRun3D(good), true));
test('sinyal yang tidak didukung browser tidak menghalangi', () =>
    assert.equal(canRun3D({ ...good, memoryGb: undefined, cores: undefined }), true));
for (const bad of [{ reducedMotion: true }, { saveData: true }, { memoryGb: 2 }, { cores: 2 }, { webgl: false }]) {
    test(`gambar diam untuk ${JSON.stringify(bad)}`, () => assert.equal(canRun3D({ ...good, ...bad }), false));
}
test('jeda panjang tidak membuat animasi melompat', () => {
    assert.equal(clampDelta(30), 0.1);
    assert.equal(clampDelta(0.016), 0.016);
});
test('lambat dinilai dari median 60 bingkai', () => {
    assert.equal(isTooSlow(Array(59).fill(0.2)), false);
    assert.equal(isTooSlow(Array(60).fill(0.06)), true);
    assert.equal(isTooSlow([...Array(55).fill(0.016), ...Array(5).fill(0.5)]), false);
});
test('rumah gelap sebelum cahaya sampai, lalu menyala penuh', () => {
    assert.equal(houseGlow(0, 0), 0);
    assert.equal(houseGlow(2.5, 0), 1);
    assert.equal(houseGlow(2.5, 7), 0);
    assert.equal(houseGlow(6, 7), 1);
});
```

- [x] **Step 2: Pastikan gagal.** `node --test resources/js/Components/landing/hero3d/support.test.ts` → FAIL, modul `support.ts` tidak ditemukan.
- [x] **Step 3: Implementasikan `support.ts`.**
  - Ambang: `memoryGb <= 2` atau `cores <= 2` ditolak; median > 0.05 detik berarti lambat; delta maksimum 0.1.
  - `houseGlow`: rumah ke-i mulai menyala pada `2 + i * 0.45` detik dan penuh 0.5 detik kemudian; hasil dijepit 0..1 dan tetap 1.
  - `readDeviceSignals` membaca `matchMedia`, `navigator.connection?.saveData`, `navigator.deviceMemory`, `navigator.hardwareConcurrency`, dan mencoba konteks `webgl2` pada kanvas sementara.
- [x] **Step 4: Pastikan lulus.** Perintah Step 2 → semua PASS.

### Task 2: Adegan desa three.js

**Files:** Create `heroScene.ts`; Modify `package.json`, `package-lock.json`

**Interfaces**
- Consumes: `clampDelta`, `isTooSlow`, `houseGlow`.
- Produces:
```ts
export interface HeroScene { setDark(dark: boolean): void; setRunning(running: boolean): void; dispose(): void }
export function createHeroScene(container: HTMLElement, options: { dark: boolean; onReady(): void; onLost(): void }): HeroScene
```

- [x] **Step 1:** `npm install three@^0.188.0 && npm install -D @types/three@^0.188.0`. Diff `package.json` hanya memuat dua paket itu.
- [x] **Step 2: Bangun adegan statis.**
  - `WebGLRenderer` dengan `alpha: true`, `antialias: true`, pixel ratio maksimum 1.75; `OrthographicCamera` isometrik; `ResizeObserver` pada `container`.
  - Pulau rumput membulat; menara di belakang; 2 ODP di tengah; 4 rumah per ODP; beberapa pohon. Material `MeshLambertMaterial` dengan `flatShading`; geometri dan material dipakai bersama.
  - Kabel berupa `TubeGeometry` dari `CatmullRomCurve3` yang sedikit melengkung: menara → ODP → rumah.
- [x] **Step 3: Tambahkan gerak.**
  - Titik cahaya berjalan sepanjang tiap kabel; terang jendela mengikuti `houseGlow`; cincin WiFi di atas atap membesar dan memudar hanya setelah rumah menyala.
  - Desa berayun ±6° dan mengikuti mouse paling banyak ±4° dengan peredaman. Dengarkan `pointermove` di `window` (passive), hanya untuk `pointerType === 'mouse'`.
  - Setelah 60 bingkai, `isTooSlow` menghentikan loop pada bingkai terakhir secara permanen; `setDark` tetap menggambar satu bingkai.
- [x] **Step 4: Siklus hidup.**
  - `setDark` mengganti warna langit/lampu/jendela (siang ↔ malam) dan menggambar ulang walau sedang berhenti.
  - `onReady` sekali setelah bingkai pertama; `onLost` saat `webglcontextlost`.
  - `dispose` menghentikan loop, melepas semua listener/observer, membuang geometri, material, dan renderer, lalu menghapus kanvas. Aman dipanggil dua kali.
- [x] **Step 5:** `npm run types` → tanpa error.

### Task 3: Pasang di hero dan verifikasi

**Files:** Create `HeroStill.tsx`, `HeroVillage.tsx`; Modify `resources/js/Components/landing/sections.tsx` (cabang `!image` di `Hero`), `public/build`

**Interfaces**
- Consumes: `canRun3D`, `readDeviceSignals`, `createHeroScene` (lewat `await import('./heroScene')`).
- Produces: `export function HeroStill()`, `export function HeroVillage()` tanpa props.

- [x] **Step 1: `HeroStill`.** SVG inline berisi menara, 2 ODP, 8 rumah berjendela menyala, dan kabel, dengan susunan mirip adegan 3D. Warna siang/malam lewat kelas `dark:`.
- [x] **Step 2: `HeroVillage`.**
  - Render `HeroStill`, lalu `div` kanvas `absolute inset-0` dengan opasitas 0 → 1 saat `onReady`; SVG memudar bersamaan.
  - Dalam `useEffect`: bila `canRun3D(readDeviceSignals())`, muat adegan. Bendera `cancelled` mencegah adegan dibuat setelah unmount. Gagal impor, gagal membuat, atau `onLost` → `dispose` dan SVG tampil lagi.
  - `MutationObserver` pada `class` milik `<html>` memanggil `setDark`.
  - `setRunning(terlihat && !document.hidden)` dari `IntersectionObserver` dan `visibilitychange`.
- [x] **Step 3: Ganti ilustrasi.** Di `sections.tsx`, kotak gradasi ungu dan SVG sinyal diganti `<HeroVillage />`. Tiga label melayang dan cabang foto tidak berubah. Pembungkus memakai `pointer-events-none`.
- [x] **Step 4: Build dan periksa pemisahan.** `npm run types && npm run build` → sukses; `heroScene-*.js` menjadi file tersendiri dan ukuran gzip-nya dicatat. `git diff app/Http/Middleware/AddSecurityHeaders.php` kosong.
- [x] **Step 5: Periksa di browser** (Playwright, 390px dan 1440px). Untuk tiap baris, pastikan konsol tanpa error atau pelanggaran CSP:

| Kondisi | Hasil yang diharapkan |
|---|---|
| Terang dan gelap, lalu toggle saat berjalan | Desa tampil; siang/malam berganti tanpa muat ulang |
| `prefers-reduced-motion: reduce` | Hanya SVG; `heroScene-*.js` tidak diminta |
| `heroScene-*.js` diblokir | SVG tetap tampil |
| Foto hero terisi (cegat props halaman, jangan ubah data) | Foto tampil; `heroScene-*.js` tidak diminta |
| `WEBGL_lose_context.loseContext()` | Kembali ke SVG |
| Pindah ke `/portal` saat file masih ditunda | Tanpa error dan tanpa kanvas tersisa |
| 390px | Tanpa scroll horizontal; desa di bawah tombol |

- [x] **Step 6: Uji regresi.** `node --test resources/js/Components/landing/hero3d/support.test.ts` dan `php artisan test --compact tests/Feature/LandingPageTest.php tests/Feature/LandingImageTest.php` → semua PASS.
- [x] **Step 7: Satu commit** berisi kode, `package*.json`, `public/build`, spec, dan plan: `Hero 3D desa fiber di landing page`. Tidak di-push.
