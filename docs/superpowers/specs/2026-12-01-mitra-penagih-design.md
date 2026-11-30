# Desain: Mitra Penagih (akses berbayar untuk investor yang menagih pelanggannya sendiri)

Tanggal: 2026-12-01 · Pemilik keputusan: Amon (Owner)

## 1. Maksud & alasan

Seorang teman Amon ikut berinvestasi di Wifi Teslatech dan memegang sendiri sebagian pelanggan ("pelanggan milik mitra").
Ia perlu masuk ke aplikasi untuk menagih pelanggan tersebut. Akses itu **berbayar**: mitra membayar biaya bulanan
ke Amon (nominal ditentukan Amon per mitra) melalui payment gateway yang sudah ada (Tripay/Duitku/Midtrans).
Mitra menagih pelanggannya **secara tunai**, dan uang tunai itu **sepenuhnya milik mitra**.

## 2. Tujuan

- Role baru **Mitra**. Akun mitra dikelola Owner dari menu Pengguna yang sudah ada.
- Owner menandai pelanggan mana yang milik mitra mana.
- Mitra login dan masuk ke area terpisah `/mitra` (bukan panel admin) yang hanya berisi pelanggan miliknya:
  daftar pelanggan + status + tagihan terbuka, catat bayar tunai, rekap uang tunai yang diterima per bulan.
- Biaya akses bulanan (langganan tetap): invoice terbit otomatis menjelang masa akses habis dan dibayar lewat QRIS/VA.
  Begitu lunas, masa akses diperpanjang satu bulan.
- Lewat masa akses dan belum bayar: mitra **tetap bisa login**, tetapi hanya bisa membuka halaman Tagihan Akses
  (dengan tombol bayar). Akses penuh kembali seketika setelah pembayaran terverifikasi webhook.
- Mitra baru: **bayar dulu, baru bisa memakai**. Invoice pertama terbit saat akun dibuat (seperti member VPN).
- Uang dari pelanggan mitra **tidak** masuk Laporan Laba Rugi Amon. Pembayaran biaya akses mitra **masuk** sebagai pendapatan Amon.
- Pelanggan mitra tidak pernah bisa membayar online (QRIS/VA) ke rekening gateway Amon. Di halaman isolir dan portal pelanggan,
  tombol bayar online diganti dengan tombol WhatsApp ke mitra.

## 3. Bukan tujuan

- Mitra tidak membuat, mengedit, atau menghapus pelanggan, paket, router, atau invoice. Mitra juga tidak memberi janji bayar,
  tidak mengirim WA lewat gateway aplikasi, dan tidak membuka trafik, ONU, maupun peta.
- Tidak ada pembagian hasil atau persentase. Biaya akses adalah nominal tetap per bulan.
- Tidak ada pencatatan setoran dari mitra ke Amon. Uang tunai pelanggan mitra memang milik mitra.
- Tidak ada payment gateway terpisah milik mitra.

## 4. Anti-tujuan (gagal meskipun "jalan")

- Mitra bisa melihat data pelanggan yang bukan miliknya, termasuk lewat URL admin yang ditebak, pencarian, ID di URL `/mitra/...`, atau respons JSON.
- Pelanggan mitra bisa membayar QRIS/VA (lewat halaman isolir, portal, bot WA/Telegram, atau POST langsung ke endpoint bayar),
  sehingga uang mitra masuk ke rekening Amon.
- Mitra yang masa aksesnya habis tidak punya jalan untuk membayar, atau sebaliknya tetap bisa memakai fitur penagihan.
- Laba Rugi Amon menghitung uang tunai milik mitra sebagai pendapatan.

## 5. Kondisi saat ini (yang dipakai ulang)

- Auth staf: `User` + spatie `HasRoles`, role Owner/Admin/Teknisi, permission di `App\Support\Permissions`,
  dan route admin di grup `Route::middleware('auth')` (`routes/web.php:156`) yang digate `can:`. Ada beberapa route
  di grup itu yang **tidak** memakai `can:` (misalnya `/dashboard`, profil, avatar). Mitra harus dicegah dari seluruh grup admin, bukan hanya dari route ber-`can:`.
- Login staf: `LoginController` mengarahkan ke `route('dashboard')`.
- Tagihan non-pelanggan sudah ada untuk VPN: `invoices.customer_id` nullable + `invoices.vpn_account_id`;
  `VpnInvoiceGenerator` (terbit N hari sebelum `expires_at`, idempoten); `ExtendVpnAccount` (perpanjang setelah lunas);
  `ApplyPayment` bercabang per jenis invoice; `CreateOnlinePayment` membuat QRIS/VA dengan `returnUrl` per jenis.
  **Fitur mitra meniru pola VPN ini.**
- Bayar tunai: `RecordCashPayment` → `ApplyPayment`, yang melunasi invoice dan membuka isolir otomatis (`ReopenCustomerJob`).
- Laba Rugi: `App\Services\Reports\ProfitLossReport` menjumlahkan semua `payments` berstatus paid.
- Bayar online pelanggan masuk lewat `IsolirPaymentController`, `CustomerPortalController::pay`, dan link di `ChatBot`.
  Template WA tagihan memuat `{link_bayar}` yang mengarah ke `/isolir/{kode}`.

## 6. Pendekatan yang dipertimbangkan

1. **Mitra memakai panel admin yang ada, data disaring per pemilik.** Halaman baru paling sedikit, tetapi data pelanggan
   muncul di banyak tempat (dashboard, topologi, pencarian, riwayat WA, laporan, trafik). Satu tempat lupa disaring berarti bocor,
   dan risikonya bertambah setiap ada fitur baru. **Ditolak.**
2. **Area khusus `/mitra` dengan halaman sendiri, akun tetap `User` ber-role Mitra.** *(Dipilih oleh Amon.)* Mitra
   diblokir dari seluruh panel admin, dan setiap query di area mitra dibatasi `mitra_id = auth()->id()`. Akun tetap dikelola
   dari menu Pengguna. Polanya sejalan dengan portal member VPN.
3. *(Dipertimbangkan, tidak diajukan)* Guard & tabel terpisah seperti `VpnMember`. Isolasinya maksimal, tetapi manajemen akun
   jadi dobel dan tidak bisa memakai menu Pengguna. Pendekatan 2 sudah cukup aman dengan middleware blokir admin.

Keputusan Amon dalam percakapan: biaya akses = **langganan bulanan tetap** (opsi A); uang tunai = **milik mitra** (opsi A);
pembangunan = **pendekatan 2**.

## 7. Desain

### 7.1 Data

- `customers.mitra_id` → FK nullable ke `users`, `nullOnDelete`, diindeks. Dalam praktik mitra yang pernah mencatat pembayaran
  tidak bisa dihapus (`UserController::destroy` menolak user yang punya `paymentsReceived`), jadi akhir kerja sama = **nonaktifkan akun** (lihat §7.8).
- `users`: `mitra_monthly_fee` (unsigned int, default 0) dan `mitra_access_until` (date, nullable).
  Kolom ini hanya bermakna untuk user ber-role Mitra.
- `invoices.mitra_id` → FK nullable ke `users` untuk invoice biaya akses (sejajar `vpn_account_id`).
  Unique (`mitra_id`, `period_start`) untuk idempotensi, seperti VPN.
- `payments.mitra_id` → FK nullable ke `users`, `restrictOnDelete` (riwayat tunai milik mitra tidak boleh berubah jadi pendapatan Amon): **snapshot** pemilik pelanggan saat pembayaran dibuat.
  Nilainya diisi `RecordCashPayment` bila `invoice->customer->mitra_id` tidak null. Laporan memakai kolom ini, bukan pemilik saat ini,
  agar riwayat tidak berubah ketika pelanggan dipindah pemilik. *(Pembayaran biaya akses mitra **tidak** memakai kolom ini, sehingga tetap dihitung sebagai pendapatan Amon.)*
- `Payment.customer_id` saat ini wajib. Ikuti cara invoice VPN menyimpan pembayaran tanpa pelanggan (cek migrasi VPN yang menjadikannya nullable).
- Role `Mitra` ditambahkan di `Permissions::byRole()` dengan permission kosong untuk admin. Akses area mitra dicek per role, bukan per permission admin.
- Setting baru `billing.mitra_invoice_days_before` (default 3), mengikuti `billing.vpn_invoice_days_before`.

### 7.2 Akses & keamanan

- Middleware `EnsureNotMitra` dipasang di seluruh grup admin `auth`: user ber-role Mitra yang membuka route admin mana pun
  diarahkan ke `/mitra` (untuk request Inertia/JSON, balas 403).
- Middleware `EnsureMitra` untuk grup `/mitra` (hanya role Mitra; Owner/Admin mendapat 403).
- Middleware `EnsureMitraAccessActive` untuk semua halaman `/mitra` kecuali Tagihan Akses, bayar, dan logout:
  bila `mitra_access_until` null atau sudah lewat dari hari ini (Asia/Jakarta), arahkan ke `/mitra/tagihan-akses`.
- `LoginController`: setelah login, Mitra diarahkan ke `/mitra`, bukan `dashboard`. `intended()` tidak boleh membawa mitra ke URL admin.
- Semua route `/mitra/...` yang menerima `{customer}` atau `{invoice}` wajib memastikan kepemilikannya (`customer.mitra_id === auth id`),
  dan menolak dengan 404, bukan 403, agar keberadaan data lain tidak bocor. Buat scope `Customer::ownedBy(User)`.
- Mitra yang `is_active = false` tidak bisa login (perilaku yang sudah ada).

### 7.3 Area mitra (`/mitra`) — Inertia + React, layout ringkas mobile-first

1. **Pelanggan** (`/mitra`): daftar pelanggan milik mitra, dengan pencarian nama/kode, status (Aktif/Isolir/Nonaktif),
   tagihan terbuka (jumlah & total), dan tombol WhatsApp (`wa.me`) ke pelanggan. Pakai eager loading.
2. **Catat bayar tunai**: modal per invoice terbuka → `RecordCashPayment` dengan kasir = mitra
   (validasi sisa tagihan sudah ada di action). Isolir terbuka otomatis lewat `ApplyPayment`.
3. **Rekap** (`/mitra/rekap?bulan=YYYY-MM`): total tunai yang diterima per bulan (`payments.mitra_id = id`, paid) beserta daftarnya.
4. **Tagihan Akses** (`/mitra/tagihan-akses`): masa akses berlaku sampai, invoice biaya akses (terbuka & riwayat),
   dan tombol bayar → pemilihan channel QRIS/VA. Pakai ulang komponen pemilih channel yang ada di portal VPN/isolir.
   Bila akses habis, halaman ini menjelaskan alasannya.
5. Profil singkat & logout.

### 7.4 Tagihan biaya akses

- `MitraInvoiceGenerator` (meniru `VpnInvoiceGenerator`): menerbitkan invoice satu bulan bila
  `mitra_access_until <= today + mitra_invoice_days_before` dan belum ada invoice non-batal yang periodenya melewati
  `mitra_access_until`. Mitra dengan fee 0 atau `is_active = false` tidak ditagih. Invoice berisi satu item "Biaya akses mitra".
- `GenerateMitraInvoicesJob` dijadwalkan harian di `routes/console.php` (mis. 08:00, `onOneServer`, `withoutOverlapping`).
- **Invoice pertama**: saat Owner membuat atau mengubah user menjadi Mitra dengan fee > 0 dan `mitra_access_until` masih null,
  terbitkan invoice dengan jatuh tempo hari ini (`issueInitial`, meniru VPN).
- `CreateOnlinePayment` menerima invoice mitra; `returnUrl` = `/mitra/tagihan-akses`.
- `ApplyPayment`: cabang baru untuk `invoice.mitra_id`. Bila lunas, jalankan `ExtendMitraAccess`:
  `mitra_access_until` = akhir periode invoice; untuk aktivasi pertama minimal satu bulan sejak dibayar (meniru `ExtendVpnAccount`).
  Tidak ada `ReopenCustomerJob` atau notifikasi pelanggan.
- Notifikasi WA ke nomor mitra (`users.phone`): invoice akses terbit (dengan link ke `/mitra/tagihan-akses`) dan akses diperpanjang.
  Template baru di `MessageTemplates` agar bisa diedit, mengikuti pola template yang ada.

### 7.5 Sisi Owner

- **Pengguna** (`/users`): role Mitra tersedia di form. Bila role = Mitra, tampilkan field "Biaya akses / bulan" dan
  "Akses berlaku sampai" (Owner boleh menyunting manual, misalnya untuk memberi gratis sebulan). Tabel menampilkan status akses mitra.
- **Pelanggan**: field pilihan "Mitra pemilik" (kosong = milik Amon) di form, **hanya bisa diubah Owner**.
  Tampilkan badge/kolom pemilik dan filter "Milik: Saya / Mitra X" di daftar pelanggan.
- Owner/Admin tetap melihat dan mengelola semua pelanggan, termasuk milik mitra. Bila Owner/Admin mencatat bayar tunai untuk
  pelanggan mitra, pembayaran tetap ditandai milik mitra (`payments.mitra_id` mengikuti pemilik pelanggan).
- **Memindah pelanggan ke mitra** (`mitra_id` berubah dari null/lainnya ke mitra): semua pembayaran gateway pelanggan itu yang masih
  `pending` di-expire, agar link QRIS/VA lama tidak bisa dibayar ke rekening Amon. Bila uang gateway tetap masuk lewat webhook
  (balapan), pembayaran itu tercatat sebagai pendapatan Amon (`mitra_id` null) karena uangnya memang di rekening Amon.
- Perubahan `customers.mitra_id` dan fee mitra dicatat di Audit Log (tambahkan ke allow-list `$audited`).

### 7.6 Mencegah uang pelanggan mitra masuk gateway Amon

- `CreateOnlinePayment`: tolak (`ValidationException`) invoice yang pelanggannya punya `mitra_id`. Ini satu-satunya titik pertahanan di sisi server.
- Halaman isolir `/isolir/{kode}` dan portal pelanggan: untuk pelanggan mitra, sembunyikan pemilih QRIS/VA dan tampilkan
  "Pembayaran dilakukan tunai melalui {nama mitra}" + tombol WhatsApp ke `users.phone` mitra.
- `ChatBot` (WA/Telegram): untuk pelanggan mitra, jangan kirim link bayar; arahkan ke WhatsApp mitra.
- Template WA tagihan/pengingat yang memuat `{link_bayar}`: untuk pelanggan mitra, `{link_bayar}` tetap mengarah ke halaman isolir
  (yang kini menampilkan kontak mitra). Notifikasi otomatis tetap dikirim dari nomor WA perusahaan seperti biasa. *(Keputusan builder/Claude; lihat §9.)*

### 7.7 Laporan

- `ProfitLossReport`: pendapatan tagihan hanya menghitung `payments.mitra_id IS NULL`. Tambahkan baris informasi
  "Uang tunai diterima mitra (bukan pendapatan)" per bulan agar Amon tetap punya gambaran.
- Dashboard (`DashboardWidgets` dan kartu sejenis): **total uang** (ditagih, terkumpul) mengecualikan invoice pelanggan yang saat ini
  ber-`mitra_id`. **Daftar tindak lanjut** (tunggakan, jatuh tempo mendatang) tetap menampilkan pelanggan mitra dengan label "Mitra {nama}".

### 7.8 Akhir kerja sama, akses habis, dan koreksi

- **Mitra dinonaktifkan** (`is_active = false`): tidak bisa login dan tidak ditagih biaya akses. Pelanggannya **tetap ber-`mitra_id` mitra itu**
  sampai Owner memindahkannya. Halaman Pelanggan diberi aksi massal "Pindahkan pemilik" (Owner saja) untuk memindahkan banyak pelanggan sekaligus
  ke Amon atau ke mitra lain. Riwayat `payments.mitra_id` tidak berubah.
- **Role user diubah dari Mitra ke role lain**: tolak bila user masih memegang pelanggan (Owner harus memindahkan pelanggannya dulu).
- **Akses mitra habis**: aturan tagihan & auto-isolir pelanggan mitra **tetap berjalan normal** (paket & harga sama seperti pelanggan Amon).
  Bila pelanggan sudah bayar tunai ke mitra tetapi mitra tak bisa mencatat, Owner/Admin mencatatnya lewat kasir biasa; pembayaran tetap
  ber-`mitra_id` mitra (§7.5).
- **Batalkan pembayaran (Owner saja)**: tombol baru di riwayat pembayaran invoice untuk pembayaran **tunai** berstatus paid.
  Efek: status pembayaran → status baru `Voided` (tambah ke enum `PaymentStatus`), `invoices.amount_paid` dikurangi, status invoice
  dihitung ulang (Paid → Partial/Unpaid/Overdue sesuai tanggal), dicatat di Audit Log dengan alasan wajib. Pelanggan **tidak** otomatis
  diisolir ulang. Auto-isolir terjadwal berikutnya yang menilai. Laporan (Laba Rugi, rekap mitra, dashboard) hanya menghitung status paid,
  jadi pembayaran yang dibatalkan otomatis keluar. Tombol ini berlaku untuk semua pembayaran tunai, bukan hanya milik mitra.

## 8. Pengujian (PHPUnit, feature)

- Mitra tidak bisa membuka route admin mana pun (sampel: `/dashboard`, `/customers`, `/invoices`, `/reports`) → diarahkan atau 403.
- Mitra hanya melihat pelanggan miliknya; akses `{customer}`/`{invoice}` milik orang lain → 404.
- Akses habis → semua halaman mitra diarahkan ke Tagihan Akses; halaman itu dan endpoint bayar tetap bisa dipakai.
- Generator: terbit di H-N, idempoten, fee 0 tidak ditagih, invoice pertama saat mitra dibuat.
- Webhook lunas → `mitra_access_until` diperpanjang dan akses kembali.
- Catat tunai oleh mitra → invoice lunas, `payments.mitra_id` terisi, isolir dibuka (job ter-dispatch).
- `CreateOnlinePayment` menolak invoice pelanggan mitra; halaman isolir pelanggan mitra tidak menampilkan channel.
- Laba Rugi mengecualikan pembayaran ber-`mitra_id` dan memasukkan pembayaran biaya akses mitra.
- Memindah pelanggan ke mitra meng-expire pembayaran gateway pending-nya; pindah pemilik massal hanya untuk Owner.
- Ubah role Mitra → lain ditolak selama masih memegang pelanggan.
- Batalkan pembayaran: hanya Owner, hanya tunai paid; `amount_paid` & status invoice dihitung ulang; laporan tidak menghitungnya.

## 9. Keputusan yang diambil Claude (bisa dikoreksi Amon)

- Mitra yang aksesnya habis tetap bisa login, tetapi hanya ke Tagihan Akses (supaya bisa membayar).
- Masa akses dihitung seperti VPN (`mitra_access_until` + invoice terbit H-3), tidak dengan tanggal tagihan tetap.
- Mitra baru wajib bayar invoice pertama sebelum bisa memakai fitur.
- Hanya Owner yang bisa mengubah pemilik pelanggan.
- Mitra tidak bisa memberi janji bayar atau mengirim WA lewat gateway aplikasi; kontak ke pelanggan lewat `wa.me` di HP mitra.
- Notifikasi WA otomatis ke pelanggan mitra tetap dikirim dari nomor perusahaan; link bayarnya membuka halaman isolir berisi kontak mitra.
- Pembayaran dicatat sebagai milik mitra berdasarkan pemilik pelanggan saat dibayar, termasuk bila dicatat oleh Owner/Admin.
- Mitra dinonaktifkan → pelanggannya tetap milik mitra sampai Owner memindahkannya (aksi massal). *(Disetujui Amon.)*
- Akses mitra habis → auto-isolir pelanggannya tetap jalan; Owner/Admin bisa mencatat tunai atas nama mitra. *(Disetujui Amon.)*
- Koreksi salah catat → tombol Batalkan pembayaran khusus Owner, status `Voided`. *(Disetujui Amon.)*
- Dashboard: total uang tanpa pelanggan mitra; daftar tunggakan/jatuh tempo tetap menampilkan mereka berlabel.
- Pelanggan dipindah ke mitra → pembayaran gateway pending-nya di-expire; uang gateway yang tetap masuk = pendapatan Amon.

## 10. Diserahkan ke builder

- Nama komponen/halaman React, tata letak area mitra (ikuti gaya portal yang ada, mobile-first).
- Struktur middleware dan nama route (`mitra.*`).
- Detail teks template WA mitra.
- Penempatan filter "Milik" di halaman Pelanggan.
