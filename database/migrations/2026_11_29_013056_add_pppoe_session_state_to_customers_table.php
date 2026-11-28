<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * Status sesi PPPoE terakhir yang terbaca dari router (null = belum pernah dibaca).
     */
    public function up(): void
    {
        Schema::table('customers', function (Blueprint $table): void {
            $table->boolean('pppoe_online')->nullable()->after('router_synced_at');
            $table->string('pppoe_address', 45)->nullable()->after('pppoe_online');
            $table->timestamp('pppoe_changed_at')->nullable()->after('pppoe_address');
            $table->index(['router_id', 'pppoe_online'], 'customers_router_pppoe_online_index');
        });
    }

    public function down(): void
    {
        Schema::table('customers', function (Blueprint $table): void {
            $table->dropIndex('customers_router_pppoe_online_index');
            $table->dropColumn(['pppoe_online', 'pppoe_address', 'pppoe_changed_at']);
        });
    }
};
