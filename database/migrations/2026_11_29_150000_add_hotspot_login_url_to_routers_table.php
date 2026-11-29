<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Alamat halaman login hotspot yang dibuka lewat QR voucher. Berbeda dari `host` (alamat API/VPN router),
     * alamat ini harus bisa dijangkau dari dalam jaringan hotspot, mis. http://10.5.50.1/login.
     */
    public function up(): void
    {
        Schema::table('routers', function (Blueprint $table) {
            $table->string('hotspot_login_url')->nullable()->after('isolir_profile');
        });
    }

    public function down(): void
    {
        Schema::table('routers', function (Blueprint $table) {
            $table->dropColumn('hotspot_login_url');
        });
    }
};
