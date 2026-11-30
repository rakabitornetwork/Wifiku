<?php

use App\Support\Permissions;
use Illuminate\Database\Migrations\Migration;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

return new class extends Migration
{
    /**
     * Role Mitra harus ada di database produksi yang sudah berjalan: deploy biasa hanya menjalankan migrasi, bukan seeder.
     * `findOrCreate` aman dijalankan berulang dan tidak menyentuh role lain (Owner/Admin/Teknisi). Role Mitra tidak
     * memiliki permission apa pun, jadi tidak ada yang perlu disinkronkan.
     */
    public function up(): void
    {
        $registrar = app(PermissionRegistrar::class);
        $registrar->forgetCachedPermissions();

        Role::findOrCreate(Permissions::MITRA_ROLE, 'web');

        $registrar->forgetCachedPermissions();
    }

    /**
     * Role sengaja dibiarkan: menghapusnya akan mencabut role dari akun mitra yang sudah ada, sedangkan
     * RoleSeeder juga membuat role yang sama, sehingga rollback tidak bisa membedakan asal-usulnya.
     */
    public function down(): void
    {
        //
    }
};
