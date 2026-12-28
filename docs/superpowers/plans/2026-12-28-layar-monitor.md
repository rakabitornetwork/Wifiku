# Layar Monitor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Layar TV yang berkeliling di Jaringan 3D dan menonjolkan masalah, dibuka dengan akun yang tidak bisa membuka hal lain.

**Architecture:** Server menghitung daftar masalah dan mengirim data tanpa identitas pelanggan. Urutan kamera dan penilaian data macet adalah fungsi murni. Adegan dari nomor 1 dipakai ulang dengan tambahan mode berkeliling.

**Tech Stack:** Laravel, spatie/laravel-permission, Inertia 3, React 19, three 0.188, PHPUnit, `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-28-layar-monitor-design.md`

## Global Constraints

- Tanpa paket baru. Satu migrasi: peran `Monitor` dan permission `monitor.view`.
- Nama, kode, nomor, dan alamat pelanggan, serta judul gangguan, tidak ada di props `/monitor`.
- Persinggahan 15 detik; pembaruan 60 detik; data macet > 3 menit; pengecekan router berhenti > 15 menit; putus massal ≥ 5 dalam 10 menit; paling banyak 30 gambar per detik.
- Halaman Jaringan 3D yang ada tidak berubah perilakunya, termasuk tidak menggambar saat diam.
- Kerja di branch `layar-monitor`; satu commit di akhir berisi kode + `public/build`, dengan identitas commit seperti riwayat.

## Review Focus

1. Akun Monitor mengetik alamat admin atau mengirim PUT ke `/profil/password`: ditolak (Task 1).
2. Router dinyalakan ulang: pelanggan yang ikut putus tidak dihitung dua kali selama router mati (Task 2).
3. Jam TV salah: penilaian data macet tetap benar (Task 3).
4. Router dihapus saat kamera menuju ke sana: tur lanjut tanpa error (Task 3).
5. Layar menyala berhari-hari: tidak ada timer atau adegan yang menumpuk (Task 4).

---

### Task 1: Peran dan gerbang akses

**Files:** Create migrasi `create_monitor_role`, `app/Http/Middleware/EnsureActiveMonitor.php`, `tests/Feature/Monitor/MonitorAccessTest.php`; Modify `app/Support/Permissions.php`, `app/Models/User.php`, `app/Http/Middleware/EnsureNotMitra.php`, `app/Http/Controllers/Auth/LoginController.php`, `app/Http/Requests/UserRequest.php`, `resources/js/pages/Users/Index.tsx`, `routes/web.php`

**Interfaces — Produces:** `Permissions::MONITOR_VIEW = 'monitor.view'`, `Permissions::MONITOR_ROLE = 'Monitor'`, `User::isMonitor(): bool`, route `monitor` (`GET /monitor`, `auth`, `EnsureActiveMonitor`, `can:monitor.view`) di luar grup `not-mitra`.

- [x] **Step 1: Tulis uji yang gagal**
  - Migrasi saja (tanpa seeder) membuat peran dan permission; Owner, Admin, dan Teknisi yang sudah ada mendapat `monitor.view`, permission lama mereka tidak berubah; dijalankan dua kali tetap aman.
  - Login Monitor menuju `/monitor`, juga bila sebelumnya membuka `/dashboard`.
  - Monitor pada `/dashboard`, `/profil`, `/topology`, `/topology/jaringan`, `/customers` → dialihkan ke `/monitor`; `PUT /profil/password` dan permintaan JSON → tidak mengubah apa pun, JSON 403.
  - `/monitor`: Owner, Admin, Teknisi, Monitor 200; Mitra 403; tamu ke login; Monitor nonaktif dikeluarkan.
  - Owner bisa membuat akun Monitor lewat `/users`; `Permissions::all()` tidak memuat nama peran.
- [x] **Step 2:** `php artisan test --compact tests/Feature/Monitor/MonitorAccessTest.php` → FAIL.
- [x] **Step 3: Implementasi.** Migrasi mengikuti `create_mitra_role`, memakai `givePermissionTo` (bukan sinkronisasi). Gerbang ditambahkan di `EnsureNotMitra` karena melindungi grup yang sama; perbarui PHPDoc-nya. Label peran: "Layar Monitor", petunjuk "Hanya membuka layar monitor di TV. Tidak bisa melihat data pelanggan atau halaman lain."
- [x] **Step 4:** Uji baru, `AccessControlTest`, dan `tests/Feature/Mitra` → PASS.

### Task 2: Data dan daftar masalah

**Files:** Create `app/Http/Controllers/MonitorController.php`, `app/Support/NetworkMap.php`, `app/Support/NetworkAlerts.php`, `tests/Feature/Monitor/MonitorDataTest.php`; Modify `app/Http/Controllers/NetworkMapController.php`

**Interfaces — Produces:** `NetworkMap::routers()`, `odps()`, `customers(bool $withIdentity)` dipakai kedua controller; props `Topology/Monitor`:
```ts
routers, odps            // seperti Jaringan 3D
customers: { id; status; online; router_id; odp_id }[]
alerts: { type: 'router_down' | 'odp_outage' | 'mass_drop'; router_id: number | null; label: string; count: number | null; since: string }[]
generated_at: string; last_router_check_at: string | null
```

- [x] **Step 1: Tulis uji yang gagal**
  - Kunci pelanggan persis `id, status, online, router_id, odp_id`; HTML halaman tidak memuat nama, kode, nomor WhatsApp pelanggan, atau judul gangguan.
  - Router mati → satu `router_down` dengan `since` = `offline_since`; pelanggannya yang baru putus tidak menambah `mass_drop`.
  - 5 pelanggan aktif putus 9 menit lalu → `mass_drop` dengan `count` 5; 4 pelanggan, 11 menit lalu, atau pelanggan isolir → tidak ada.
  - Gangguan terbuka → `odp_outage` berlabel kode ODP; yang selesai tidak ada.
  - Urutan `since` terbaru lebih dulu; `last_router_check_at` = pengecekan terbaru dari semua router.
- [x] **Step 2:** `php artisan test --compact tests/Feature/Monitor/MonitorDataTest.php` → FAIL.
- [x] **Step 3: Implementasi.** Putus massal dihitung satu query agregat per router, bukan per pelanggan.
- [x] **Step 4:** Uji baru dan `NetworkMapControllerTest` → PASS.

### Task 3: Tur kamera dan data macet

**Files:** Create `resources/js/Components/network3d/monitor.ts`, `monitor.test.ts`; Modify `types.ts` (nama dan kode menjadi opsional), `networkScene.ts`, `NetworkCanvas.tsx`, `NetworkSummary.tsx`

**Interfaces — Produces:**
```ts
export type Stop = number | null | undefined          // id router | tanpa router | seluruh jaringan
export function tourStops(islands: Island[], alertRouterIds: Set<number>): Stop[]
export function nextStop(stops: Stop[], current: Stop): Stop
export function freshness(input: { sinceReceivedMs: number; generatedAt: string; lastRouterCheckAt: string | null }): 'ok' | 'no-data' | 'checks-stopped'
// NetworkScene
setTouring(on: boolean): void   // gerak pelan terus-menerus, perpindahan 3 detik, kontrol dan klik mati
```

- [x] **Step 1: Tulis uji yang gagal**
  - Tanpa masalah, router 1, 2, 3 dan router kosong 4 → `[undefined, 1, 2, 3]`.
  - Router 2 bermasalah → `[undefined, 2, 1, 2, 3, 2]`. Router bermasalah tanpa pelanggan tetap dikunjungi.
  - Dua yang bermasalah bergantian mengisi sela; tidak pernah ada dua persinggahan sama yang berurutan, juga saat berputar kembali.
  - `nextStop` dengan `current` yang sudah hilang → persinggahan pertama.
  - `freshness`: 181 detik → `no-data`; 179 → `ok`; pengecekan router 16 menit sebelum `generatedAt` → `checks-stopped`; `null` → `ok`. Tidak memakai jam perangkat.
- [x] **Step 2:** `node --test resources/js/Components/network3d/monitor.test.ts` → FAIL.
- [x] **Step 3: Implementasi** fungsi murni, lalu `setTouring`: ayunan pelan di sekitar titik singgah, paling banyak 30 gambar per detik, berhenti saat `document.hidden`. `isTooSlow` → tetap 3D tetapi hanya digambar saat berpindah.
- [x] **Step 4:** Uji `monitor.test.ts` dan `layout.test.ts` → PASS; `npm run types` → tanpa error.

### Task 4: Halaman monitor

**Files:** Create `resources/js/pages/Topology/Monitor.tsx`; Modify `resources/js/app.tsx` (tanpa `AppLayout`), `resources/js/pages/Topology/Network.tsx` (tombol, bila `monitor.view`), `public/build`

- [x] **Step 1: Halaman.** Kepala, adegan, daftar masalah, dan jam pembaruan seperti di spec. Jam dihitung dari `generated_at` + waktu berjalan sejak diterima, zona Asia/Jakarta. Selalu bertema gelap tanpa mengubah tema tersimpan. Daftar masalah memakai `role="status"`.
- [x] **Step 2: Perilaku.** `usePoll(60000)`; satu timer tur yang dibersihkan saat unmount; layar penuh; `navigator.wakeLock` diminta ulang saat halaman terlihat lagi. Tombol keluar untuk akun Monitor, tombol kembali untuk yang lain.
- [x] **Step 3:** `npm run types && npm run build` → sukses.
- [x] **Step 4: Periksa di browser** dengan database sementara (1920×1080 dan 390px; waktu dipercepat):

| Kondisi | Hasil yang diharapkan |
|---|---|
| Normal | Kamera berpindah sendiri; angka dan jam benar |
| Router mati, putus massal, gangguan ODP | Ketiganya terdaftar; kamera lebih sering ke sana |
| Server tidak menjawab | Peringatan data macet muncul, hilang saat pulih |
| Halaman disembunyikan | Tidak menggambar |
| 30 pembaruan beruntun | Satu kanvas, satu timer, memori JS tidak terus naik |
| "Kurangi gerakan" | Ringkas, tanpa tur |
| Login sebagai Monitor | Langsung ke `/monitor`; `/customers` kembali ke `/monitor` |
| Jaringan 3D biasa | Klik, filter, dan diam tanpa menggambar tetap seperti semula |

- [x] **Step 5: Regresi.** `vendor/bin/pint --dirty --format agent`, lalu paralel: seluruh PHPUnit dalam 6 bagian, semua uji `node`, dan `npm run types` → semua PASS.
- [x] **Step 6:** Satu commit: `Layar monitor jaringan dan akun khusus Monitor`. Tidak di-push.
