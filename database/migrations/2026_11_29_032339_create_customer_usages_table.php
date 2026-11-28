<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Pemakaian bandwidth per pelanggan per bulan. Satu baris per bulan sehingga "reset tiap tanggal 1" cukup berupa
     * baris baru, sedangkan bulan-bulan sebelumnya tetap tersimpan. Counter terakhir dari router disimpan untuk
     * menghitung selisih pada pembacaan berikutnya.
     */
    public function up(): void
    {
        Schema::create('customer_usages', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->date('month');
            $table->unsignedBigInteger('download_bytes')->default(0);
            $table->unsignedBigInteger('upload_bytes')->default(0);
            $table->unsignedBigInteger('last_rx_byte')->nullable();
            $table->unsignedBigInteger('last_tx_byte')->nullable();
            $table->timestamps();

            $table->unique(['customer_id', 'month']);
            $table->index('month');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('customer_usages');
    }
};
