# Cek Paket di Landing (nomor 3 dari 5)

Status: disetujui Amon, 28 Des 2026.

## Tujuan

Pengunjung awam sulit membayangkan beda 7, 15, dan 25 Mbps. Bagian ini membuat bedanya terlihat (cahaya di kabel) dan terukur (waktu unduh), tepat sebelum mereka membaca harga.

Bukan tujuan: menyarankan paket, menjanjikan kecepatan nyata, mengubah kartu harga atau tombol WhatsApp, menambah pengaturan di panel admin.

## Pendekatan

- **A. Aliran cahaya + waktu unduh (dipilih).** Ringan, angkanya bisa dipertanggungjawabkan.
- B. Tanya kebutuhan lalu sarankan paket: saran bisa meleset dan jadi bahan komplain.
- C. Tiga jalur berdampingan: sempit di HP dan lebih berat.

## Yang dilihat pengunjung

```
   [ 7 Mbps ]  [ 15 Mbps ]  [ 25 Mbps ]
     nama paket di bawah tiap angka
   tiang ODP ━━●━━●━━●━━●━━▶ rumah
   Unduh file 1 GB: sekitar 9 menit
   Perkiraan pada kecepatan penuh paket. Kecepatan nyata bisa berbeda.
   [kartu harga, isi dan tombolnya tetap]
```

- Letaknya di bagian `#harga`, di antara judul dan kartu harga.
- Tombol paket adalah pilihan tunggal (radio), bisa dipakai dengan keyboard. Urutannya sama dengan kartu: termurah dulu.
- Pilihan awal: paket unggulan pertama yang kecepatannya terbaca; kalau tidak ada, paket pertama yang kecepatannya terbaca.
- Kartu paket yang dipilih diberi garis tepi. Kartu tidak ikut bergeser.
- Bagian ini tidak tampil bila paket yang kecepatannya terbaca kurang dari dua. Kartu harga tetap tampil seperti sekarang.

## Angka

- File 1 GB = 8.000 megabit. Waktu = 8.000 / Mbps, dibulatkan: di bawah 1 menit dalam detik, di bawah 1 jam dalam menit, selebihnya dalam jam dan menit. Contoh: 7 → 19 menit, 15 → 9 menit, 25 → 5 menit.
- Dihitung dari kecepatan paket di database, tidak ditulis tangan.
- **Kecepatan unduh memakai angka kedua dari rate limit.** MikroTik menulis `unggah/unduh`, sedangkan Landing sekarang membaca angka pertama. Untuk paket yang kedua angkanya sama (semua paket yang tampil sekarang) tidak ada yang berubah. Untuk paket seperti `5M/20M`, kartu akan menampilkan 20 Mbps, bukan 5 Mbps.
- Burst (mis. 10 Mbps sesaat pada paket 7 Mbps) tidak dihitung dan tidak disebut.

## Gerak cahaya

- Jumlah cahaya yang sampai per detik sebanding dengan kecepatan paket. Pembagiannya rata antara laju dan kerapatan (masing-masing akar dari perbandingan terhadap paket tercepat), supaya paket termurah tetap terlihat hidup.
- Paket tercepat: 8 cahaya, 1,2 detik dari tiang ke rumah. Perbandingan terkecil yang dipakai 0,04 supaya paket sangat lambat tidak tampak mati.
- Ganti paket: laju berubah halus, tidak melompat.
- Pemandangan: satu tiang ODP, satu kabel, satu rumah dengan jendela menyala, gaya dan warna sama dengan hero, mengikuti mode terang/gelap.

## Perangkat dan beban

- three.js baru diunduh saat bagian harga tinggal sekitar 300 piksel dari layar, dan hanya bila `canRun3D` mengizinkan. Di halaman tanpa foto hero berkasnya sudah terunduh oleh hero.
- Berhenti menggambar saat di luar layar atau tab tersembunyi.
- HP lemah, hemat data, gerak dikurangi, 3D gagal dimuat atau hilang: gambar diam. Tombol dan waktu unduh tetap berfungsi.
- Perangkat yang ternyata lambat: 3D membeku; ganti paket hanya menggambar satu bingkai.
- Tinggi area gambar tetap sejak awal supaya halaman tidak bergeser.

## Aksesibilitas

- Gambar disembunyikan dari pembaca layar; hasilnya ada di teks dengan `aria-live="polite"`.
- Lebar 390 piksel tidak menimbulkan geser ke samping; tombol turun baris bila paketnya banyak.

## Diserahkan ke pelaksana

Warna persis, bentuk gambar diam, dan ukuran area gambar.
