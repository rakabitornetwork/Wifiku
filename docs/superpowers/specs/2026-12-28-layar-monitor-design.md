# Layar Monitor: Desain (nomor 2 dari 5)

Status: disetujui Amon, 28 Des 2026 (akun khusus Monitor).

## Tujuan
Orang di kantor langsung tahu ada masalah jaringan dari TV, tanpa menyentuh apa pun, dan TV itu tidak membuka data lain.

## Yang tampil
- Halaman `/monitor` tanpa sidebar: nama perusahaan, tanggal dan jam, jumlah online/offline/isolir/tidak diketahui.
- Adegan Jaringan 3D. Kamera singgah 15 detik per router yang punya pelanggan, lalu tampak seluruh jaringan. Router bermasalah dikunjungi lagi setelah setiap persinggahan lain.
- Daftar masalah, terbaru di atas, paling banyak 5 baris lalu "+N lainnya":
  - router mati, dengan jam mulainya;
  - gangguan ODP yang masih terbuka;
  - 5 pelanggan aktif atau lebih di satu router yang online putus dalam 10 menit terakhir.
- Tanpa masalah: "Semua router terhubung".
- Data diperbarui tiap 60 detik, dengan jam pembaruan terakhir.
- **Peringatan data macet** menutupi bagian atas layar bila data baru tidak diterima lebih dari 3 menit, atau bila tidak ada satu pun router yang dicek selama lebih dari 15 menit (pengecekan di server berhenti).
- Tombol layar penuh; layar dijaga agar tidak tidur bila browser mendukung.
- Tombol **Layar monitor** di halaman Jaringan 3D.

## Akses
- Permission baru `monitor.view` untuk Owner, Admin, Teknisi, dan peran baru **Monitor**. Monitor tidak punya permission lain.
- Akun Monitor langsung ke `/monitor` setelah login. **Semua halaman admin lain, termasuk Dashboard dan Profil, tertutup** dan dialihkan ke `/monitor`. Ini perlu gerbang sendiri karena kedua halaman itu tidak memeriksa permission.
- Akun Monitor yang dinonaktifkan keluar pada pembaruan berikutnya.
- Password akun Monitor hanya bisa diganti Owner lewat menu pengguna.
- Peran dibuat lewat migrasi, karena deploy tidak menjalankan seeder.

## Privasi
Nama, kode, nomor, dan alamat pelanggan tidak dikirim ke halaman ini. Yang dikirim: id, status, online, router, ODP. Judul gangguan tidak ditampilkan karena ditulis bebas; hanya kode ODP. Rumah tidak bisa diklik.

## Ringan
- Animasi paling banyak 30 gambar per detik, dan hanya saat halaman terlihat.
- TV lemah, "kurangi gerakan", atau 3D gagal: versi Ringkas tanpa kamera berkeliling.

## Bukan tujuan
Suara alarm, notifikasi WhatsApp baru, tautan tanpa login, pengaturan ambang di panel admin.

## Pendekatan
- **A. Akun khusus Monitor (dipilih Amon):** aman bila TV dipakai orang lain; perlu satu migrasi.
- B. Tautan rahasia: mudah, tetapi siapa pun yang memegangnya bisa melihat.
- C. Akun biasa: tanpa kerja tambahan, tetapi TV membuka seluruh aplikasi.

## Diserahkan ke pembangun
Ukuran huruf, tata letak persis, dan kehalusan gerak kamera.
