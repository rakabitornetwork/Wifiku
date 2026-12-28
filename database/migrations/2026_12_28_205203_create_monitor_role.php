<?php

use App\Support\Permissions;
use Illuminate\Database\Migrations\Migration;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

return new class extends Migration
{
    /**
     * Deploy hanya menjalankan migrasi (tanpa seeder), jadi role Monitor dan permission-nya dibuat di sini.
     * Role staf yang sudah ada hanya ditambah satu permission; permission lain yang mungkin sudah disesuaikan tidak disentuh.
     */
    public function up(): void
    {
        $registrar = app(PermissionRegistrar::class);
        $registrar->forgetCachedPermissions();

        Permission::findOrCreate(Permissions::MONITOR_VIEW, 'web');
        $registrar->forgetCachedPermissions();

        Role::findOrCreate(Permissions::MONITOR_ROLE, 'web')->givePermissionTo(Permissions::MONITOR_VIEW);
        Role::query()
            ->where('guard_name', 'web')
            ->whereIn('name', ['Owner', 'Admin', 'Teknisi'])
            ->each(fn (Role $role) => $role->givePermissionTo(Permissions::MONITOR_VIEW));

        $registrar->forgetCachedPermissions();
    }

    /**
     * Sengaja dibiarkan: menghapus role akan mencabutnya dari akun monitor yang sudah ada.
     */
    public function down(): void
    {
        //
    }
};
