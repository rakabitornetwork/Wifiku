<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * GenieACS diganti RACS: kolom ID perangkat di aset dan grup pengaturan ikut berganti nama.
 */
return new class extends Migration
{
    /**
     * Run the migrations.
     */
    public function up(): void
    {
        $this->rename('genieacs', 'racs');
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        $this->rename('racs', 'genieacs');
    }

    private function rename(string $from, string $to): void
    {
        Schema::table('assets', function (Blueprint $table) use ($from, $to) {
            $table->renameColumn("{$from}_device_id", "{$to}_device_id");
        });

        Schema::table('assets', function (Blueprint $table) use ($from, $to) {
            $table->renameIndex("assets_{$from}_device_id_unique", "assets_{$to}_device_id_unique");
        });

        DB::table('settings')->where('group', $from)->update(['group' => $to]);
    }
};
