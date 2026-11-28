<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Pemakaian bandwidth satu pelanggan dalam satu hari menurut WIB (download = ke pelanggan, upload = dari pelanggan).
 */
#[Fillable(['customer_id', 'date', 'download_bytes', 'upload_bytes'])]
class CustomerDailyUsage extends Model
{
    /** Hari yang disimpan; baris lebih lama dibuang oleh jadwal harian. */
    public const RETENTION_DAYS = 62;

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return ['download_bytes' => 'integer', 'upload_bytes' => 'integer'];
    }

    /**
     * Tanggal hari ini menurut WIB (kunci baris hari ini).
     */
    public static function today(): string
    {
        return now(CustomerUsage::TIMEZONE)->toDateString();
    }

    /**
     * @return BelongsTo<Customer, $this>
     */
    public function customer(): BelongsTo
    {
        return $this->belongsTo(Customer::class);
    }
}
