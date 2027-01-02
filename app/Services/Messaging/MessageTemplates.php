<?php

namespace App\Services\Messaging;

use App\Enums\WhatsappMessageType;
use App\Models\MessageTemplate;
use App\Models\User;
use App\Services\Settings\SettingService;

/**
 * Daftar template pesan otomatis ke pelanggan: teks bawaan, variabel yang tersedia, dan penggantian oleh Owner.
 * Satu teks dipakai untuk WhatsApp dan Telegram (Telegram menambahkan ikon di depannya). Variabel ditulis {nama_variabel}
 * dan diisi saat pesan dikirim; template yang diubah wajib mempertahankan variabel yang ditandai penting (mis. tautan bayar).
 */
class MessageTemplates
{
    public const MAX_LENGTH = 1500;

    /**
     * @var array<string, array{label: string, topic: string|null, type: WhatsappMessageType, icon: string, when: string, editable: bool, placeholders: array<string, string>, required: list<string>, sample: array<string, string>, sample_next?: array<string, string>, default: string, immediate?: bool}>
     */
    private const DEFINITIONS = [
        'welcome' => [
            'label' => 'Selamat datang pelanggan baru',
            'topic' => 'welcome',
            'type' => WhatsappMessageType::Welcome,
            'icon' => '🎉',
            'when' => 'Sekali, saat pelanggan baru berstatus aktif didaftarkan di panel (butuh nomor WhatsApp).',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama pelanggan', 'perusahaan' => 'Nama perusahaan', 'kode_pelanggan' => 'Kode pelanggan', 'link_portal' => 'Tautan login portal pelanggan', 'info_tagihan' => 'Ringkasan tagihan pertama (prorata) dan tagihan berikutnya'],
            'required' => ['kode_pelanggan'],
            'sample' => ['info_tagihan' => "Info tagihan:\n• Tagihan pertama (prorata 21/30 hari): Rp 105.000, terbit 13/12/2026, jatuh tempo 20/12/2026.\n• Selanjutnya Rp 150.000/bulan, terbit tiap tanggal 3."],
            'default' => "Halo {nama},\n\nSelamat bergabung dan selamat datang di layanan internet {perusahaan}! 🎉\nTerima kasih telah mempercayakan koneksi internet Anda kepada kami.\n\nKode pelanggan Anda: {kode_pelanggan}\nSimpan kode ini untuk keperluan layanan.\n\n{info_tagihan}\n\nDi portal pelanggan Anda bisa melihat tagihan, mengecek status ONU, dan mengganti nama serta password WiFi:\n{link_portal}\n(masuk dengan nomor WhatsApp ini)\n\nBila ada kendala, balas pesan ini atau hubungi CS kami. Selamat menikmati internetnya!",
        ],
        'invoice_issued' => [
            'label' => 'Tagihan baru',
            'topic' => 'invoice',
            'type' => WhatsappMessageType::Invoice,
            'icon' => '🧾',
            'when' => 'Saat invoice terbit, pukul 08.00 pada tanggal tagihan pelanggan.',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama pelanggan', 'perusahaan' => 'Nama perusahaan', 'periode_mulai' => 'Awal periode tagihan', 'periode_selesai' => 'Akhir periode tagihan', 'no_invoice' => 'Nomor invoice', 'total' => 'Total tagihan', 'jatuh_tempo' => 'Tanggal jatuh tempo', 'kode_pelanggan' => 'Kode pelanggan', 'link_bayar' => 'Tautan bayar online', 'link_portal' => 'Tautan login portal pelanggan', 'rincian' => 'Rincian: perhitungan prorata (tagihan pertama), tunggakan, dan jadwal tagihan berikutnya'],
            'required' => ['link_bayar'],
            'sample' => ['periode_mulai' => '13/12/2026', 'periode_selesai' => '02/01/2027', 'no_invoice' => 'INV/2612/00123', 'total' => 'Rp 105.000', 'jatuh_tempo' => '20/12/2026', 'rincian' => "Rincian tagihan:\n• Paket: Home 20 Mbps (Rp 150.000/bulan)\n• Layanan aktif sejak 13/12/2026, jadi ditagih 21 dari 30 hari (prorata bulan pertama).\n• Perhitungan: Rp 150.000 × 21/30 = Rp 105.000\n• Tagihan berikutnya terbit 03/01/2027. Mulai tagihan berikutnya, biaya penuh Rp 150.000 per bulan."],
            'sample_next' => ['periode_mulai' => '03/01/2027', 'periode_selesai' => '02/02/2027', 'no_invoice' => 'INV/2701/00188', 'total' => 'Rp 150.000', 'jatuh_tempo' => '10/01/2027', 'rincian' => "Rincian tagihan:\n• Paket: Home 20 Mbps (Rp 150.000/bulan)\n• Periode: 03/01/2027 s.d. 02/02/2027\n• Biaya bulan ini: Rp 150.000\n• Tunggakan sebelumnya: Rp 150.000 (1 tagihan)\n• Tagihan berikutnya terbit 03/02/2027."],
            'default' => "Halo {nama},\n\nTagihan internet {perusahaan} periode {periode_mulai} s.d. {periode_selesai} sudah terbit.\nNo. invoice: {no_invoice}\nTotal: {total}\nJatuh tempo: {jatuh_tempo}\nKode pelanggan: {kode_pelanggan}\n\n{rincian}\n\nBayar online (QRIS/VA): {link_bayar}\nCek status ONU & ganti WiFi: {link_portal} (masuk dengan nomor WhatsApp ini)\nTerima kasih.",
        ],
        'invoice_reminder' => [
            'label' => 'Pengingat sebelum jatuh tempo',
            'topic' => 'reminder',
            'type' => WhatsappMessageType::Reminder,
            'icon' => '⏰',
            'when' => 'Pukul 09.00, sekian hari sebelum jatuh tempo (bawaan 3 hari).',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama pelanggan', 'no_invoice' => 'Nomor invoice', 'sisa' => 'Sisa tagihan', 'jatuh_tempo' => 'Tanggal jatuh tempo', 'kode_pelanggan' => 'Kode pelanggan', 'link_bayar' => 'Tautan bayar online'],
            'required' => ['link_bayar'],
            'sample' => ['no_invoice' => 'INV/2026/00123', 'sisa' => 'Rp 150.000', 'jatuh_tempo' => '10/12/2026'],
            'default' => "Halo {nama},\n\nMengingatkan tagihan {no_invoice} sebesar {sisa} jatuh tempo pada {jatuh_tempo}.\nMohon lakukan pembayaran sebelum jatuh tempo agar layanan tidak terisolir otomatis.\nKode pelanggan: {kode_pelanggan}\n\nBayar online: {link_bayar}",
        ],
        'invoice_due_today' => [
            'label' => 'Pengingat hari jatuh tempo',
            'topic' => 'due_today',
            'type' => WhatsappMessageType::Reminder,
            'icon' => '⏳',
            'when' => 'Pukul 09.10 pada hari jatuh tempo; pelanggan dalam masa Janji Bayar dilewati.',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama pelanggan', 'no_invoice' => 'Nomor invoice', 'sisa' => 'Sisa tagihan', 'jatuh_tempo' => 'Tanggal jatuh tempo (hari ini)', 'kode_pelanggan' => 'Kode pelanggan', 'link_bayar' => 'Tautan bayar online'],
            'required' => ['link_bayar'],
            'sample' => ['no_invoice' => 'INV/2026/00123', 'sisa' => 'Rp 150.000', 'jatuh_tempo' => '10/12/2026'],
            'default' => "Halo {nama},\n\nTagihan {no_invoice} sebesar {sisa} jatuh tempo HARI INI ({jatuh_tempo}).\nMohon lunasi hari ini agar layanan internet tidak diisolir otomatis.\nKode pelanggan: {kode_pelanggan}\n\nBayar online (QRIS/VA): {link_bayar}",
        ],
        'payment_received' => [
            'label' => 'Bukti pembayaran',
            'topic' => 'receipt',
            'type' => WhatsappMessageType::Receipt,
            'icon' => '💳',
            'when' => 'Segera setelah pembayaran diterima, online maupun tunai.',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama pelanggan', 'jumlah' => 'Jumlah yang dibayar', 'no_invoice' => 'Nomor invoice', 'waktu' => 'Waktu pembayaran', 'status_tagihan' => 'Kalimat LUNAS atau sisa tagihan', 'referensi' => 'Kode referensi pembayaran'],
            'required' => [],
            'sample' => ['jumlah' => 'Rp 150.000', 'no_invoice' => 'INV/2026/00123', 'waktu' => '08/12/2026 14:32', 'status_tagihan' => 'Status tagihan: LUNAS.', 'referensi' => 'PAY-20261208-AB12'],
            'default' => "Halo {nama},\n\nPembayaran {jumlah} untuk {no_invoice} telah kami terima pada {waktu}.\n{status_tagihan}\nRef: {referensi}\nTerima kasih.",
        ],
        'isolated' => [
            'immediate' => true,
            'label' => 'Pemberitahuan isolir',
            'topic' => 'isolated',
            'type' => WhatsappMessageType::Isolir,
            'icon' => '🔴',
            'when' => 'Setelah layanan berhasil dipindah ke profil isolir (tagihan lewat jatuh tempo).',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama pelanggan', 'perusahaan' => 'Nama perusahaan', 'link_bayar' => 'Tautan bayar online'],
            'required' => ['link_bayar'],
            'sample' => [],
            'default' => "Halo {nama},\n\nLayanan internet {perusahaan} Anda sementara diisolir karena tagihan telah melewati jatuh tempo.\nLihat tagihan dan bayar online: {link_bayar}\nLayanan aktif kembali otomatis setelah pembayaran diterima.",
        ],
        'reopened' => [
            'immediate' => true,
            'label' => 'Layanan aktif kembali',
            'topic' => 'reopened',
            'type' => WhatsappMessageType::Isolir,
            'icon' => '🟢',
            'when' => 'Setelah pembayaran melunasi tunggakan dan layanan dibuka kembali di router.',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama pelanggan', 'perusahaan' => 'Nama perusahaan'],
            'required' => [],
            'sample' => [],
            'default' => "Halo {nama},\n\nLayanan internet {perusahaan} Anda telah aktif kembali. Bila belum tersambung, silakan matikan lalu nyalakan ulang modem.\nTerima kasih.",
        ],
        'extension_granted' => [
            'immediate' => true,
            'label' => 'Janji Bayar disetujui',
            'topic' => 'extension',
            'type' => WhatsappMessageType::Reminder,
            'icon' => '🤝',
            'when' => 'Saat admin menyetujui perpanjangan pembayaran (Janji Bayar).',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama pelanggan', 'perusahaan' => 'Nama perusahaan', 'sampai_tanggal' => 'Tanggal akhir perpanjangan', 'total' => 'Total tagihan yang harus dilunasi', 'link_bayar' => 'Tautan bayar online'],
            'required' => ['link_bayar'],
            'sample' => ['sampai_tanggal' => '15/12/2026', 'total' => 'Rp 150.000'],
            'default' => "Halo {nama},\n\nPermintaan perpanjangan pembayaran Anda disetujui. Layanan internet {perusahaan} tetap aktif sampai {sampai_tanggal}.\nTotal tagihan yang harus dilunasi: {total}.\nLihat tagihan dan bayar online: {link_bayar}\nMohon lunasi sebelum tanggal tersebut agar layanan tidak terisolir.",
        ],
        'extension_ending' => [
            'immediate' => true,
            'label' => 'Janji Bayar hampir berakhir',
            'topic' => 'extension',
            'type' => WhatsappMessageType::Reminder,
            'icon' => '⏰',
            'when' => 'Pukul 09.05, sehari sebelum masa perpanjangan berakhir.',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama pelanggan', 'total' => 'Tagihan yang belum lunas', 'link_bayar' => 'Tautan bayar online'],
            'required' => ['link_bayar'],
            'sample' => ['total' => 'Rp 150.000'],
            'default' => "Halo {nama},\n\nMasa perpanjangan pembayaran Anda berakhir besok. Tagihan yang belum lunas: {total}.\nBayar online: {link_bayar}\nBila belum dibayar, layanan akan diisolir otomatis.",
        ],
        'outage' => [
            'label' => 'Pengumuman gangguan',
            'topic' => 'outage',
            'type' => WhatsappMessageType::Outage,
            'icon' => '⚠️',
            'when' => 'Saat admin mengumumkan gangguan pada sebuah ODP; dikirim ke semua pelanggan di ODP itu.',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama pelanggan', 'pesan' => 'Isi pengumuman yang diketik admin', 'perusahaan' => 'Nama perusahaan'],
            'required' => ['pesan'],
            'sample' => ['pesan' => 'Terjadi gangguan fiber optik di area Anda. Teknisi sedang menangani, mohon maaf atas ketidaknyamanannya.'],
            'default' => "Halo {nama},\n\n{pesan}\n\n— {perusahaan}",
        ],
        'outage_resolved' => [
            'label' => 'Gangguan teratasi',
            'topic' => 'outage',
            'type' => WhatsappMessageType::Outage,
            'icon' => '✅',
            'when' => 'Saat admin menandai gangguan selesai.',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama pelanggan', 'judul' => 'Judul gangguan', 'perusahaan' => 'Nama perusahaan'],
            'required' => [],
            'sample' => ['judul' => 'Gangguan fiber optik'],
            'default' => "Halo {nama},\n\nGangguan jaringan di area Anda ({judul}) telah teratasi. Bila internet belum tersambung, mohon matikan lalu nyalakan ulang modem.\nTerima kasih atas kesabarannya.\n\n— {perusahaan}",
        ],
        'vpn_invoice_issued' => [
            'label' => 'VPN — Tagihan baru',
            'topic' => null,
            'type' => WhatsappMessageType::Invoice,
            'icon' => '🧾',
            'when' => 'Saat invoice aktivasi atau perpanjangan VPN Tunnel terbit.',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama pembeli VPN', 'perusahaan' => 'Nama perusahaan', 'username' => 'Username akun VPN', 'jenis' => 'Tagihan aktivasi atau tagihan perpanjangan', 'periode_mulai' => 'Awal periode', 'periode_selesai' => 'Akhir periode', 'no_invoice' => 'Nomor invoice', 'total' => 'Total tagihan', 'jatuh_tempo' => 'Tanggal jatuh tempo', 'link_bayar' => 'Tautan bayar online'],
            'required' => ['link_bayar'],
            'sample' => ['username' => 'tunnel-budi', 'jenis' => 'Tagihan perpanjangan', 'periode_mulai' => '01/01/2027', 'periode_selesai' => '31/01/2027', 'no_invoice' => 'INV/2612/00123', 'total' => 'Rp 25.000', 'jatuh_tempo' => '01/01/2027'],
            'default' => "Halo {nama},\n\n{jenis} VPN Tunnel {perusahaan} (akun {username}) periode {periode_mulai} s.d. {periode_selesai} sudah terbit.\nNo. invoice: {no_invoice}\nTotal: {total}\nJatuh tempo: {jatuh_tempo}\n\nBayar online (QRIS/VA): {link_bayar}\nTerima kasih.",
        ],
        'vpn_invoice_reminder' => [
            'label' => 'VPN — Pengingat sebelum jatuh tempo',
            'topic' => null,
            'type' => WhatsappMessageType::Reminder,
            'icon' => '⏰',
            'when' => 'Beberapa hari sebelum jatuh tempo tagihan VPN Tunnel.',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama pembeli VPN', 'perusahaan' => 'Nama perusahaan', 'username' => 'Username akun VPN', 'no_invoice' => 'Nomor invoice', 'sisa' => 'Sisa tagihan', 'jatuh_tempo' => 'Tanggal jatuh tempo', 'link_bayar' => 'Tautan bayar online'],
            'required' => ['link_bayar'],
            'sample' => ['username' => 'tunnel-budi', 'no_invoice' => 'INV/2612/00123', 'sisa' => 'Rp 25.000', 'jatuh_tempo' => '01/01/2027'],
            'default' => "Halo {nama},\n\nMengingatkan tagihan {no_invoice} sebesar {sisa} untuk VPN Tunnel akun {username} jatuh tempo pada {jatuh_tempo}.\nBila tidak dibayar, tunnel VPN akan terputus otomatis setelah masa berlaku habis.\n\nBayar online: {link_bayar}",
        ],
        'vpn_invoice_due_today' => [
            'label' => 'VPN — Pengingat hari jatuh tempo',
            'topic' => null,
            'type' => WhatsappMessageType::Reminder,
            'icon' => '⏳',
            'when' => 'Pada hari jatuh tempo tagihan VPN Tunnel yang belum dibayar.',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama pembeli VPN', 'perusahaan' => 'Nama perusahaan', 'username' => 'Username akun VPN', 'no_invoice' => 'Nomor invoice', 'sisa' => 'Sisa tagihan', 'link_bayar' => 'Tautan bayar online'],
            'required' => ['link_bayar'],
            'sample' => ['username' => 'tunnel-budi', 'no_invoice' => 'INV/2612/00123', 'sisa' => 'Rp 25.000'],
            'default' => "Halo {nama},\n\nHari ini jatuh tempo tagihan {no_invoice} sebesar {sisa} untuk VPN Tunnel akun {username}.\nBila belum dibayar, tunnel VPN akan terputus otomatis lewat tengah malam nanti.\n\nBayar online (QRIS/VA): {link_bayar}",
        ],
        'vpn_payment_received' => [
            'label' => 'VPN — Bukti pembayaran',
            'topic' => null,
            'type' => WhatsappMessageType::Receipt,
            'icon' => '💳',
            'when' => 'Segera setelah pembayaran tagihan VPN Tunnel diterima (online, tunai, atau transfer).',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama pembeli VPN', 'jumlah' => 'Jumlah yang dibayar', 'no_invoice' => 'Nomor invoice', 'waktu' => 'Waktu pembayaran', 'status_tagihan' => 'Kalimat LUNAS atau sisa tagihan', 'referensi' => 'Kode referensi pembayaran'],
            'required' => [],
            'sample' => ['jumlah' => 'Rp 25.000', 'no_invoice' => 'INV/2612/00123', 'waktu' => '01/01/2027 14:32', 'status_tagihan' => 'Status tagihan: LUNAS.', 'referensi' => 'PAY-20270101-AB12'],
            'default' => "Halo {nama},\n\nPembayaran {jumlah} untuk {no_invoice} telah kami terima pada {waktu}.\n{status_tagihan}\nRef: {referensi}\nTerima kasih.",
        ],
        'vpn_activated' => [
            'label' => 'VPN — Akun aktif pertama kali',
            'topic' => null,
            'type' => WhatsappMessageType::Receipt,
            'icon' => '🟢',
            'when' => 'Setelah pembayaran pertama diterima dan akun VPN Tunnel baru diaktifkan.',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama pembeli VPN', 'perusahaan' => 'Nama perusahaan', 'username' => 'Username akun VPN', 'berlaku_sampai' => 'Tanggal akhir masa berlaku', 'link_member' => 'Tautan portal member VPN'],
            'required' => [],
            'sample' => ['username' => 'tunnel-budi', 'berlaku_sampai' => '31/01/2027', 'link_member' => 'https://contoh.id/vpn/member'],
            'default' => "Halo {nama},\n\nPembayaran diterima. VPN Tunnel akun {username} sudah aktif dan berlaku sampai {berlaku_sampai}. Buka portal untuk melihat script RouterOS: {link_member}\nTerima kasih.",
        ],
        'vpn_extended' => [
            'label' => 'VPN — Akun diperpanjang',
            'topic' => null,
            'type' => WhatsappMessageType::Receipt,
            'icon' => '🔁',
            'when' => 'Setelah perpanjangan dibayar saat akun VPN Tunnel masih aktif.',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama pembeli VPN', 'perusahaan' => 'Nama perusahaan', 'username' => 'Username akun VPN', 'berlaku_sampai' => 'Tanggal akhir masa berlaku'],
            'required' => [],
            'sample' => ['username' => 'tunnel-budi', 'berlaku_sampai' => '28/02/2027'],
            'default' => "Halo {nama},\n\nVPN Tunnel akun {username} diperpanjang sampai {berlaku_sampai}.\nTerima kasih.",
        ],
        'vpn_reopened' => [
            'label' => 'VPN — Akun aktif kembali',
            'topic' => null,
            'type' => WhatsappMessageType::Receipt,
            'icon' => '🟢',
            'when' => 'Setelah perpanjangan dibayar saat tunnel sempat terputus karena masa berlaku habis.',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama pembeli VPN', 'perusahaan' => 'Nama perusahaan', 'username' => 'Username akun VPN', 'berlaku_sampai' => 'Tanggal akhir masa berlaku'],
            'required' => [],
            'sample' => ['username' => 'tunnel-budi', 'berlaku_sampai' => '28/02/2027'],
            'default' => "Halo {nama},\n\nVPN Tunnel akun {username} aktif kembali dan berlaku sampai {berlaku_sampai}. Tunnel akan tersambung otomatis.\nTerima kasih.",
        ],
        'vpn_suspended' => [
            'label' => 'VPN — Tunnel diputus',
            'topic' => null,
            'type' => WhatsappMessageType::Isolir,
            'icon' => '🔴',
            'when' => 'Saat masa berlaku habis dan tunnel VPN diputus otomatis.',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama pembeli VPN', 'perusahaan' => 'Nama perusahaan', 'username' => 'Username akun VPN', 'link_bayar' => 'Tautan perpanjang dan bayar online'],
            'required' => ['link_bayar'],
            'sample' => ['username' => 'tunnel-budi'],
            'default' => "Halo {nama},\n\nMasa berlaku VPN Tunnel akun {username} telah habis sehingga tunnel diputus.\nPerpanjang dan aktifkan kembali otomatis lewat: {link_bayar}",
        ],
        'vpn_deleted' => [
            'label' => 'VPN — Akun dihapus otomatis',
            'topic' => null,
            'type' => WhatsappMessageType::Isolir,
            'icon' => '🗑️',
            'when' => 'Saat akun VPN Tunnel dihapus karena tidak diperpanjang selama satu bulan.',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama pembeli VPN', 'perusahaan' => 'Nama perusahaan', 'username' => 'Username akun VPN', 'link_member' => 'Tautan portal member VPN'],
            'required' => [],
            'sample' => ['username' => 'tunnel-budi', 'link_member' => 'https://contoh.id/vpn/member'],
            'default' => "Halo {nama},\n\nAkun VPN Tunnel {username} kami hapus karena tidak diperpanjang selama satu bulan sejak masa berlakunya habis.\nUntuk berlangganan lagi, buat akun baru lewat: {link_member}",
        ],
        'vpn_password_reset' => [
            'label' => 'VPN — Reset password member',
            'topic' => null,
            'type' => WhatsappMessageType::PasswordReset,
            'icon' => '🔑',
            'when' => 'Saat member VPN meminta tautan reset password.',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama member', 'perusahaan' => 'Nama perusahaan', 'link_reset' => 'Tautan membuat password baru (berlaku 60 menit)'],
            'required' => ['link_reset'],
            'sample' => ['link_reset' => 'https://contoh.id/vpn/member/reset-password/abc123'],
            'default' => "Halo {nama},\n\nKami menerima permintaan reset password akun VPN Tunnel {perusahaan} Anda.\nBuka tautan ini untuk membuat password baru (berlaku 60 menit):\n{link_reset}\n\nAbaikan pesan ini bila Anda tidak memintanya; password Anda tidak berubah.",
        ],
        'vpn_password_changed' => [
            'label' => 'VPN — Password member diubah',
            'topic' => null,
            'type' => WhatsappMessageType::PasswordReset,
            'icon' => '🔑',
            'when' => 'Setelah password akun member VPN diubah.',
            'editable' => true,
            'placeholders' => ['nama' => 'Nama member', 'perusahaan' => 'Nama perusahaan'],
            'required' => [],
            'sample' => [],
            'default' => "Halo {nama},\n\nPassword akun VPN Tunnel {perusahaan} Anda baru saja diubah.\nBila bukan Anda yang melakukannya, segera hubungi CS.",
        ],
        'login_code' => [
            'label' => 'Kode OTP login portal',
            'topic' => null,
            'type' => WhatsappMessageType::AccountSecurity,
            'icon' => '🔐',
            'when' => 'Saat pelanggan meminta kode masuk di portal atau bot. Dikunci karena menyangkut keamanan.',
            'editable' => false,
            'placeholders' => ['perusahaan' => 'Nama perusahaan', 'kode' => 'Kode OTP 6 digit', 'menit' => 'Masa berlaku (menit)'],
            'required' => ['kode'],
            'sample' => ['kode' => '123456', 'menit' => '10'],
            'default' => "Halo,\n\nKode masuk portal pelanggan {perusahaan}: *{kode}*\nBerlaku {menit} menit. Jangan bagikan kode ini kepada siapa pun, termasuk petugas.\n\nAbaikan pesan ini bila Anda tidak memintanya.",
        ],
    ];

    public function __construct(private readonly SettingService $settings) {}

    /**
     * @return array<string, array{label: string, topic: string|null, type: WhatsappMessageType, icon: string, when: string, editable: bool, placeholders: array<string, string>, required: list<string>, sample: array<string, string>, sample_next?: array<string, string>, default: string, immediate?: bool}>
     */
    public function definitions(): array
    {
        return self::DEFINITIONS;
    }

    public function exists(string $key): bool
    {
        return isset(self::DEFINITIONS[$key]);
    }

    /**
     * @return array{label: string, topic: string|null, type: WhatsappMessageType, icon: string, when: string, editable: bool, placeholders: array<string, string>, required: list<string>, sample: array<string, string>, sample_next?: array<string, string>, default: string, immediate?: bool}
     */
    public function definition(string $key): array
    {
        return self::DEFINITIONS[$key] ?? throw new \InvalidArgumentException("Template pesan tidak dikenal: {$key}");
    }

    /**
     * Teks yang berlaku: hasil suntingan Owner bila ada (dan template boleh disunting), selain itu teks bawaan.
     */
    public function body(string $key): string
    {
        $definition = $this->definition($key);

        if (! $definition['editable']) {
            return $definition['default'];
        }

        // Tanpa cache antarpermintaan: worker antrean berumur panjang harus langsung memakai teks yang baru disimpan Owner.
        return MessageTemplate::query()->where('key', $key)->value('body') ?? $definition['default'];
    }

    public function isCustomised(string $key): bool
    {
        return MessageTemplate::query()->where('key', $key)->exists();
    }

    /**
     * @param  array<string, scalar|null>  $variables
     */
    public function render(string $key, array $variables): string
    {
        return $this->fill($this->body($key), $variables);
    }

    /**
     * Seperti render(), tetapi tanpa kalimat ancaman isolir; untuk pelanggan dengan bypass isolir otomatis.
     * Teks dibersihkan sebelum variabel diisi, sehingga tautan bayar (/isolir/...) tidak ikut terhapus.
     *
     * @param  array<string, scalar|null>  $variables
     */
    public function renderWithoutIsolationWarning(string $key, array $variables): string
    {
        $definition = $this->definition($key);
        $body = $this->stripIsolationWarning($this->body($key));

        // Suntingan Owner bisa menaruh variabel penting di dalam kalimat isolir; pakai teks bawaan agar tidak hilang.
        foreach ($definition['required'] as $placeholder) {
            if (! str_contains($body, '{'.$placeholder.'}')) {
                $body = $this->stripIsolationWarning($definition['default']);

                break;
            }
        }

        return $this->fill($body, $variables);
    }

    /**
     * Buang anak kalimat "agar/supaya ... isolir"; kalimat lain yang masih menyebut isolir atau pemutusan dibuang utuh.
     */
    private function stripIsolationWarning(string $body): string
    {
        $warning = '(?:isolir|(?:di|ter)putus|pemutusan)';
        $lines = [];

        foreach (preg_split('/\R/u', $body) as $line) {
            if (preg_match("/{$warning}/iu", $line) !== 1) {
                $lines[] = $line;

                continue;
            }

            $sentences = preg_split('/(?<=[.!?])\s+/u', $line);
            $sentences = array_map(fn (string $sentence): string => (string) preg_replace("/[,\s]+(?:agar|supaya)\b.*{$warning}.*?([.!?]*)$/iu", '$1', $sentence), $sentences);
            $kept = array_filter($sentences, fn (string $sentence): bool => preg_match("/{$warning}/iu", $sentence) !== 1);

            if ($kept !== []) {
                $lines[] = implode(' ', $kept);
            }
        }

        return trim((string) preg_replace('/\n{3,}/', "\n\n", implode("\n", $lines)));
    }

    /**
     * @param  array<string, scalar|null>  $variables
     */
    public function fill(string $body, array $variables): string
    {
        return (string) preg_replace_callback('/\{([a-z_]+)\}/', fn (array $match): string => array_key_exists($match[1], $variables) ? (string) $variables[$match[1]] : $match[0], $body);
    }

    /**
     * Data contoh untuk pratinjau dan penyuntingan: nilai statis template ditambah nilai yang bergantung pada pengaturan.
     *
     * @return array<string, string>
     */
    public function sample(string $key, bool $next = false): array
    {
        $definition = $this->definition($key);

        return [
            'nama' => 'Budi Santoso',
            'perusahaan' => (string) $this->settings->get('company', 'name'),
            'kode_pelanggan' => 'IDP26120001',
            'link_bayar' => route('isolir.show', 'IDP26120001'),
            'link_portal' => route('portal.login'),
            ...($next ? ($definition['sample_next'] ?? $definition['sample']) : $definition['sample']),
        ];
    }

    /**
     * Galat pada teks yang diajukan; daftar kosong berarti boleh disimpan.
     *
     * @return list<string>
     */
    public function validate(string $key, string $body): array
    {
        $definition = $this->definition($key);
        $errors = [];

        if (trim($body) === '') {
            return ['Teks pesan tidak boleh kosong.'];
        }

        if (mb_strlen($body) > self::MAX_LENGTH) {
            $errors[] = 'Teks pesan maksimal '.self::MAX_LENGTH.' karakter.';
        }

        preg_match_all('/\{([a-z_]+)\}/', $body, $found);
        $used = array_unique($found[1]);

        if ($unknown = array_diff($used, array_keys($definition['placeholders']))) {
            $errors[] = 'Variabel tidak dikenal: {'.implode('}, {', $unknown).'}.';
        }

        if ($missing = array_diff($definition['required'], $used)) {
            $errors[] = 'Variabel penting harus tetap ada: {'.implode('}, {', $missing).'}.';
        }

        return $errors;
    }

    public function save(string $key, string $body, ?User $user): void
    {
        MessageTemplate::query()->updateOrCreate(['key' => $key], ['body' => $body, 'updated_by' => $user?->id]);
    }

    public function reset(string $key): void
    {
        MessageTemplate::query()->where('key', $key)->delete();
    }
}
