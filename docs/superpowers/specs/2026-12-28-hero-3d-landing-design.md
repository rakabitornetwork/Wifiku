# Hero 3D Landing: Desain

Status: disetujui Amon, 28 Des 2026.

## Tujuan
Kesan pertama yang langsung menunjukkan "internet fiber sampai ke rumah", supaya calon pelanggan menekan Konsultasi Gratis. (Tujuan ini tafsiran kami; belum dikoreksi Amon.)

## Yang dibangun
- Desa mini low-poly dilihat miring dari atas: satu menara, 2 tiang ODP, sekitar 8 rumah.
- Cahaya mengalir dari menara lewat kabel; saat sampai, jendela rumah menyala dan muncul gelombang WiFi.
- Desa berayun pelan dan sedikit mengikuti mouse. Tanpa zoom atau putar, sehingga scroll di HP tidak terganggu.
- Siang di mode terang, malam di mode gelap; mengikuti toggle tanpa muat ulang.
- Desktop: di kolom kanan hero. HP: di bawah teks dan tombol.

## Aturan
- Foto hero tetap menang: 3D hanya menggantikan ilustrasi ungu saat foto kosong. Saat foto terisi, three.js tidak diunduh.
- Teks dan tombol tampil lebih dulu; three.js dimuat terpisah (lazy) dan tidak masuk bundel halaman lain.
- Animasi berhenti saat hero di luar layar atau tab tersembunyi.
- Gambar diam menjadi cadangan untuk HP lemah, hemat data, "kurangi gerakan", WebGL tidak ada, atau 3D gagal dimuat.
- Adegan hanya hiasan: disembunyikan dari pembaca layar dan tidak menangkap sentuhan.
- Sumber daya GPU dilepas saat pindah halaman.

## Batasan
- Satu dependensi baru: `three` (dan `@types/three` untuk pengembangan).
- Bentuk dibuat lewat kode, tanpa unduhan model atau tekstur. CSP tidak dilonggarkan.

## Bukan tujuan
Mode 3D Peta Topologi, landing VPN, pengaturan adegan di panel admin, perubahan teks hero.

## Pendekatan
1. **Three.js langsung (dipilih Amon):** paling ringan dan cukup untuk satu adegan.
2. React Three Fiber: lebih enak untuk banyak adegan, tetapi menambah paket.
3. Video hasil render: aman untuk HP lemah, tetapi tidak interaktif dan sulit mengikuti tema.

## Diserahkan ke pembangun
Warna, posisi objek, kecepatan animasi, ambang "HP lemah", dan bentuk gambar cadangan.
