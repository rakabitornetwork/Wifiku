<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Pemakaian bandwidth harian per pelanggan untuk peringkat harian dan mingguan di dashboard. Data lama dipangkas
     * terjadwal; total bulanan tetap ada di customer_usages.
     */
    public function up(): void
    {
        Schema::create('customer_daily_usages', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('customer_id')->constrained()->cascadeOnDelete();
            $table->date('date');
            $table->unsignedBigInteger('download_bytes')->default(0);
            $table->unsignedBigInteger('upload_bytes')->default(0);
            $table->timestamps();

            $table->unique(['customer_id', 'date']);
            $table->index('date');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('customer_daily_usages');
    }
};
