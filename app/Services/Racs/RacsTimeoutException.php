<?php

namespace App\Services\Racs;

/**
 * RACS menerima permintaan tetapi tidak membalas sebelum batas waktu (berbeda dari gagal menyambung).
 * Task yang sudah dibuat di NBI tetap berjalan, sehingga hasilnya belum bisa dipastikan.
 */
class RacsTimeoutException extends RacsException {}
