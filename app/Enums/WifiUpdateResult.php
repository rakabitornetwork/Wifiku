<?php

namespace App\Enums;

/**
 * Hasil perintah ubah SSID/password Wi-Fi ke ONT lewat GenieACS.
 */
enum WifiUpdateResult
{
    /** ONT menjawab dan perubahan langsung diterapkan. */
    case Applied;

    /** ONT tidak terjangkau; task diantrekan dan diterapkan saat ONT inform berikutnya. */
    case Queued;

    /** Task sudah dikirim ke GenieACS tetapi balasannya habis waktu; mungkin sudah atau akan segera diterapkan. */
    case Unconfirmed;
}
