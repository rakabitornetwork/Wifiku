<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Tanggal pasang sebenarnya, terpisah dari `installed_at` yang berfungsi sebagai awal penagihan (menentukan
     * siklus, prorata, dan kapan invoice pertama terbit). Memisahkan keduanya membuat tanggal pasang bisa dirapikan
     * tanpa memicu penagihan.
     *
     * Semua pelanggan yang sudah ada diberi tanggal pasang 1 Januari 2022 atas permintaan pemilik.
     */
    public function up(): void
    {
        Schema::table('customers', function (Blueprint $table) {
            $table->date('installed_on')->nullable()->after('installed_at');
        });

        DB::table('customers')->update(['installed_on' => '2022-01-01']);
    }

    public function down(): void
    {
        Schema::table('customers', function (Blueprint $table) {
            $table->dropColumn('installed_on');
        });
    }
};
