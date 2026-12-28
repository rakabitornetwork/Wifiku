# Simulasi Sinyal WiFi di Landing (nomor 4 dari 5)

Status: disetujui Amon, 28 Des 2026.

## Tujuan

Pengunjung mencoba sendiri bahwa letak router menentukan sinyal, menemukan ruangan yang lemah, lalu meminta survey gratis.

Bukan tujuan: mengukur rumah pengunjung, menggambar denah sendiri, menampilkan dBm, menjual perangkat tertentu, menyimpan data.

## Pendekatan

- **A. Tiga contoh rumah, router bisa digeser (dipilih).**
- B. Gambar denah sendiri: sulit di HP, hasilnya bisa dikira hasil ukur.
- C. Perbandingan dua gambar diam: tidak bisa dicoba.

## Yang dilihat pengunjung

```
 [Rumah kecil 6×9 m] [Rumah memanjang 5×15 m] [Dua lantai 6×8 m]
 denah 3D dilihat dari atas miring, lantai berwarna, router bisa digeser
 Kuat ■  Sedang ▨  Lemah ▦
 Sinyal lemah di: Kamar belakang dan Dapur
 [◀ ▲ ▼ ▶]  [Pindah lantai]  [Letakkan di posisi terbaik]
 Perkiraan untuk rumah berdinding bata, bukan hasil ukur.
 [Minta survey gratis lewat WhatsApp]
```

- Bagian baru `#simulasi-sinyal`, tepat setelah `#harga`. Menu atas tidak ditambah.
- Judul "Coba letakkan router di rumah Anda"; teksnya di `LandingContent` seperti bagian lain.
- Router mulai di pojok depan. Ganti contoh rumah mengembalikan router ke pojok depan.
- Bisa digeser dengan mouse atau jari, tombol arah di layar, dan tombol panah keyboard. Router selalu menempel ke petak terdekat di dalam rumah.
- Menyentuh router lalu menggeser tidak menggulir halaman; menyentuh bagian lain tetap menggulir.
- Rumah dua lantai: kedua lantai tampil bersamaan, lantai atas di sebelah lantai bawah. **Pindah lantai** hanya ada di contoh ini.
- Kalimat hasil, menurut kondisi:
  - ada yang lemah: `Sinyal lemah di: …`
  - tidak ada yang lemah: `Tidak ada ruangan yang sinyalnya lemah.`
  - setelah **posisi terbaik** masih ada yang lemah: ditambah `Satu router tidak cukup untuk rumah ini. Biasanya perlu akses poin tambahan.` Kalimat ini jujur untuk rumah dua lantai, dan sesuai layanan mesh yang sudah ditawarkan.
- WhatsApp: `Halo {nama}, saya ingin survey sinyal gratis. Rumah saya mirip contoh "{contoh}".` Tanpa nomor WhatsApp: tombol menuju `#kontak`.

## Perhitungan

- Kuat sinyal = −38 − 24·log10(jarak meter, paling dekat 1) − 7 per dinding bata − 18 per lantai beton. Tinggi antarlantai 3 m. Celah pintu tidak meredam.
- Dasarnya model umum jarak + dinding (COST 231 multi-wall) untuk 2,4 GHz. Perabot, tetangga, dan jenis router tidak dihitung, karena itu ditulis sebagai perkiraan.
- Kuat ≥ −60, sedang ≥ −70, lemah di bawahnya. Nilai ruangan = median petak 0,5 m di dalamnya.
- Posisi terbaik = petak yang nilai ruangan terburuknya paling baik; bila sama, rata-ratanya paling baik.
- Hasil yang sudah dicoba dengan rumus ini:

| Contoh | Lemah saat di pojok depan | Lemah di posisi terbaik |
|---|---|---|
| Rumah kecil | Kamar belakang, Dapur | tidak ada |
| Rumah memanjang | Kamar 2, Lorong, Ruang makan, Dapur | tidak ada |
| Dua lantai | tiga ruangan atas | Kamar utama, Kamar anak |

## Tampilan dan perangkat

- Denah 2D (SVG) selalu menjadi dasar dan memuat semua fungsi. 3D menggantikannya bila `canRun3D` mengizinkan, dimuat saat tinggal sekitar 300 piksel dari layar.
- 3D hanya menggambar saat ada perubahan (geser, ganti rumah, tema, ukuran), jadi diam = tidak memakai baterai.
- HP lemah, hemat data, gerak dikurangi, atau 3D gagal: denah 2D tetap dipakai dengan posisi router yang sama.
- Tingkat sinyal dibedakan juga dengan pola dan nama, tidak hanya warna. Nama ruangan tertulis di denah.
- Hasil dibacakan pembaca layar setelah router berhenti bergerak, bukan pada setiap petak.
- Tidak ada geser ke samping di lebar 390 piksel; tinggi area tetap saat 3D muncul dan saat ganti contoh.
- Tidak ada migrasi, paket baru, atau permintaan ke server.

## Diserahkan ke pelaksana

Warna persis, sudut kamera, bentuk router, dan ukuran area gambar.
