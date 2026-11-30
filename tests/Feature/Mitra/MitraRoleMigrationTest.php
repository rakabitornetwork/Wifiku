<?php

namespace Tests\Feature\Mitra;

use App\Models\User;
use App\Support\Permissions;
use Database\Seeders\RoleSeeder;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;
use Tests\TestCase;

/**
 * Deploy hanya menjalankan `migrate --force` (tanpa seeder), jadi role Mitra wajib dibuat oleh migrasi.
 * Tes di sini sengaja tidak memakai CreatesUsers karena trait itu selalu menjalankan RoleSeeder.
 */
class MitraRoleMigrationTest extends TestCase
{
    use RefreshDatabase;

    private function mitraRoleMigration(): Migration
    {
        $files = glob(database_path('migrations/*_create_mitra_role.php'));
        $this->assertCount(1, $files, 'Migrasi role Mitra tidak ditemukan.');

        return require $files[0];
    }

    public function test_migrations_alone_create_the_mitra_role(): void
    {
        $this->assertTrue(Role::where('name', Permissions::MITRA_ROLE)->where('guard_name', 'web')->exists());
    }

    public function test_customer_pages_render_for_owner_without_role_seeder(): void
    {
        Role::findOrCreate('Owner', 'web');
        $owner = User::factory()->create()->assignRole('Owner');

        $this->actingAs($owner)->get('/customers')->assertOk();
        $this->actingAs($owner)->get('/customers/create')->assertOk();
    }

    public function test_failed_role_sync_does_not_leave_a_half_created_user(): void
    {
        Role::findOrCreate('Owner', 'web');
        $owner = User::factory()->create()->assignRole('Owner');
        Role::where('name', Permissions::MITRA_ROLE)->delete();
        app(PermissionRegistrar::class)->forgetCachedPermissions();

        $this->actingAs($owner)->post('/users', [
            'name' => 'Mitra Baru',
            'email' => 'mitra.baru@example.com',
            'phone' => '081234567890',
            'role' => Permissions::MITRA_ROLE,
            'password' => 'rahasia-123',
            'is_active' => true,
            'mitra_monthly_fee' => 150000,
        ])->assertServerError();

        $this->assertDatabaseMissing('users', ['email' => 'mitra.baru@example.com']);
    }

    public function test_migration_is_idempotent_and_safe_after_role_seeder(): void
    {
        $this->seed(RoleSeeder::class);
        $migration = $this->mitraRoleMigration();

        $migration->up();
        $migration->up();

        $this->assertSame(1, Role::where('name', Permissions::MITRA_ROLE)->count());
        $this->assertSame(1, Role::where('name', 'Owner')->count());
    }
}
