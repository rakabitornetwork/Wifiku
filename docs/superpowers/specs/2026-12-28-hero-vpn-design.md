# Hero VPN Tunnel (nomor 5 dari 5)

Status: disetujui Amon, 28 Des 2026.

## Tujuan

Pengunjung `/vpn-tunnel` langsung paham jalurnya: router menyambung keluar ke server kami, lalu laptop bisa membuka router itu lewat server, tanpa IP publik di sisi router.

Bukan tujuan: menjanjikan keamanan, menampilkan lokasi atau jumlah server, mengubah judul, harga, tombol, atau bagian lain, mengubah bagian VPN di halaman depan.

## Pendekatan

- **A. Terowongan cahaya dengan jalur nyata (dipilih).**
- B. Kamera masuk ke dalam terowongan: tidak menjelaskan apa pun, bisa membuat pusing.
- C. Bola dunia dengan garis: umum, dan memberi kesan ada server di banyak kota.

## Yang dilihat pengunjung

```
   💻 ─ ─ ─ ▶ [Server VPN] ═══●═══●═══▶ 📡 Router MikroTik
   Anda        IP publik     L2TP & SSTP    Tanpa IP publik
              [Winbox] [API] [SSH] [Web]
```

- Letaknya di dalam bagian pembuka, di bawah baris harga. Judul dan tombol daftar tetap yang pertama terlihat.
- Label tempat: `Anda` / `dari mana saja`; `Server VPN` / `IP publik`; `Router MikroTik` / `tanpa IP publik`.
- Label terowongan mengikuti protokol server yang aktif (`L2TP`, `SSTP`, atau `L2TP & SSTP`). Tidak ada yang aktif: `VPN Tunnel`.
- Empat layanan selalu tertulis; yang sedang lewat ditandai.
- Lebar HP: susunan tegak, laptop di atas, server di tengah, router di bawah.
- Tidak ada gambar gembok, perisai, atau kata "aman" di gambar ini. MS-CHAPv2 dan MPPE tergolong enkripsi lama.

## Cerita gerak

| Waktu | Yang terjadi |
|---|---|
| 0–1,2 detik | cahaya bergerak dari router ke server (router yang menyambung keluar) |
| 1,2–2 detik | terowongan menyala dari server ke router |
| 2 detik dan seterusnya | setiap 3,2 detik satu paket: laptop → server → router, lalu balasannya kembali ke laptop |

- Tiap paket mewakili satu layanan, berurutan Winbox, API, SSH, Web, lalu kembali ke Winbox.
- Kamera diam, supaya label tetap di tempatnya.
- Cerita mulai setelah sebagian besar gambar terlihat (70% gambar, atau memenuhi 70% layar), dan berhenti sementara saat di luar layar.

## Perangkat dan beban

- Memakai `useLandingScene`: three.js hanya diunduh di perangkat yang mampu, saat gambar tinggal sekitar 300 piksel dari layar.
- Gambar diam (SVG) tampil lebih dulu, dan tetap dipakai di HP lemah, hemat data, gerak dikurangi, atau bila 3D gagal. Label sama persis.
- Perangkat yang ternyata lambat: berhenti dengan terowongan menyala.
- Tinggi area tetap sejak awal. Tidak ada geser ke samping di 390 piksel. Mode terang dan gelap.
- Gambar disembunyikan dari pembaca layar; satu kalimat tersembunyi menjelaskan jalurnya.
- Tanpa migrasi, paket baru, atau perubahan server.

## Diserahkan ke pelaksana

Warna persis, bentuk laptop, server, dan router, serta ukuran area gambar.
