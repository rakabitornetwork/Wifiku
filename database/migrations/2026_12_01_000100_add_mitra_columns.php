<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Mitra Penagih: pelanggan, invoice, dan pembayaran dapat dimiliki seorang mitra (user ber-role Mitra).
     * Biaya akses bulanan dan masa akses disimpan pada user mitra.
     */
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->unsignedInteger('mitra_monthly_fee')->default(0);
            $table->date('mitra_access_until')->nullable();
        });

        Schema::table('customers', function (Blueprint $table) {
            $table->foreignId('mitra_id')->nullable()->constrained('users')->nullOnDelete();
            $table->index('mitra_id');
        });

        Schema::table('invoices', function (Blueprint $table) {
            $table->foreignId('mitra_id')->nullable()->after('vpn_account_id')->constrained('users')->restrictOnDelete();
            $table->unique(['mitra_id', 'period_start']);
        });

        Schema::table('payments', function (Blueprint $table) {
            $table->foreignId('mitra_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->index('mitra_id');
        });
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->dropIndex(['mitra_id']);
            $table->dropConstrainedForeignId('mitra_id');
        });

        Schema::table('invoices', function (Blueprint $table) {
            $table->dropUnique(['mitra_id', 'period_start']);
            $table->dropConstrainedForeignId('mitra_id');
        });

        Schema::table('customers', function (Blueprint $table) {
            $table->dropIndex(['mitra_id']);
            $table->dropConstrainedForeignId('mitra_id');
        });

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['mitra_monthly_fee', 'mitra_access_until']);
        });
    }
};
