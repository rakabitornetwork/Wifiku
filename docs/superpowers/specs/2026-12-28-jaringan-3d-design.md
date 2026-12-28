# Jaringan 3D: Desain (nomor 1 dari 5)

Status: disetujui Amon, 28 Des 2026 (denah per router).

## Tujuan
Admin dan teknisi melihat kondisi seluruh jaringan dalam sekali pandang: router mana yang mati, ODP mana yang banyak pelanggannya offline, dan siapa yang terisolir.

## Dasar data (database lokal, 28 Des 2026)
361 pelanggan aktif/isolir, semuanya punya router dan status PPPoE yang dijadwalkan diperbarui tiap menit. Hanya 1 yang punya koordinat, ODP, dan desa. Karena itu letak rumah adalah **denah skematis per router**, bukan lokasi GPS.

## Yang dibangun
- Halaman `/topology/jaringan`, dibuka lewat tab **Peta | Jaringan 3D** di Peta Topologi & ODP.
- **Pulau** per router dengan menara. Menara merah jika router mati, abu-abu jika belum diketahui. Router tanpa pelanggan tetap tampil kecil.
- **Kelompok** di tiap pulau: satu per ODP yang punya pelanggan, lalu "Belum ada ODP". Label ODP menampilkan port terpakai/total dan tanda gangguan yang masih terbuka.
- **Rumah** per pelanggan aktif atau isolir: menyala = online, gelap = offline, merah dengan penanda di atas atap = isolir, abu-abu = tidak diketahui (belum terpantau atau router mati). Isolir mengalahkan status lain.
- Label pulau: nama router dan "online/total".
- Geser, zoom, dan putar terbatas. Klik rumah membuka info pelanggan yang sama dengan popup peta.
- Filter router dan status; pencarian nama atau kode yang membawa kamera ke rumahnya.
- Data diperbarui tiap 60 detik tanpa memindahkan kamera atau menutup info yang terbuka.
- **Tampilan Ringkas** 2D: daftar per router dan kelompok, satu tombol berwarna per pelanggan. Otomatis dipakai bila 3D tidak layak, dan bisa dipilih manual. Ini juga jalur untuk keyboard dan pembaca layar.

## Aturan
- Izin: `topology.view` untuk halaman; info pelanggan tetap butuh `customers.view`. Tanpa izin itu, rumah tidak bisa diklik.
- Data yang dikirim dibatasi: id, kode, nama, status, online, router, ODP. Tidak ada nomor WhatsApp, alamat, atau kredensial router.
- Letak rumah tetap saat status berubah; hanya berubah saat pelanggan, router, atau ODP berubah.
- Layar digambar hanya saat ada perubahan atau kamera bergerak, supaya hemat baterai.
- Hanya memakai `three` yang sudah ada. Tanpa migrasi dan tanpa tekstur unduhan. CSP tidak dilonggarkan.

## Bukan tujuan
Mengedit lokasi, ODP, atau kabel (tetap di tab Peta); posisi GPS dalam 3D; animasi berkeliling (nomor 2).

## Pendekatan
- **A. Denah per router (dipilih Amon):** langsung berguna untuk semua pelanggan; letak tidak sesuai lokasi asli.
- B. Peta 3D GPS: letak nyata, tetapi 360 pelanggan perlu koordinat dulu.

## Diserahkan ke pembangun
Jarak, ukuran, warna persis, batas zoom, dan bentuk label.

## Nomor 2–5
Masing-masing mendapat desain sendiri setelah nomor sebelumnya selesai.
2. **Layar monitor:** adegan ini dalam layar penuh, kamera berkeliling, nama pelanggan disembunyikan.
3. **Cek paket di Landing:** aliran cahaya mengikuti kecepatan paket; kartu harga tetap ada.
4. **Simulasi sinyal WiFi:** 3 contoh denah, router bisa digeser, berlabel "perkiraan", tombol survei ke WhatsApp.
5. **Hero VPN Tunnel:** terowongan cahaya dengan gambar diam sebagai cadangan.
