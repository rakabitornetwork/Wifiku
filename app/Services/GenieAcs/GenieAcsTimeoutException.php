<?php

namespace App\Services\GenieAcs;

/**
 * GenieACS menerima permintaan tetapi tidak membalas sebelum batas waktu (berbeda dari gagal menyambung).
 * Task yang sudah dibuat di NBI tetap berjalan, sehingga hasilnya belum bisa dipastikan.
 */
class GenieAcsTimeoutException extends GenieAcsException {}
