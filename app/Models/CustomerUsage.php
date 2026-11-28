<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Pemakaian bandwidth satu pelanggan dalam satu bulan (download = ke pelanggan, upload = dari pelanggan).
 */
#[Fillable(['customer_id', 'month', 'download_bytes', 'upload_bytes', 'last_rx_byte', 'last_tx_byte'])]
class CustomerUsage extends Model
{
    /** Zona waktu penentu pergantian bulan (reset tiap tanggal 1 pukul 00.00). */
    public const TIMEZONE = 'Asia/Jakarta';

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'download_bytes' => 'integer',
            'upload_bytes' => 'integer',
            'last_rx_byte' => 'integer',
            'last_tx_byte' => 'integer',
        ];
    }

    /**
     * Tanggal 1 bulan berjalan menurut WIB, dipakai sebagai kunci baris bulan ini.
     */
    public static function currentMonth(): string
    {
        return now(self::TIMEZONE)->startOfMonth()->toDateString();
    }

    /**
     * @return BelongsTo<Customer, $this>
     */
    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }
}
