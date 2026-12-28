<?php

namespace Tests\Feature\Monitor;

use App\Models\User;
use App\Support\Permissions;
use Database\Seeders\RoleSeeder;
use Illuminate\Auth\Notifications\ResetPassword;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Notification;
use PHPUnit\Framework\Attributes\DataProvider;
use Spatie\Permission\Models\Permission;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class MonitorAccessTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    private function monitorRoleMigration(): Migration
    {
        $files = glob(database_path('migrations/*_create_monitor_role.php'));
        $this->assertCount(1, $files, 'Migrasi role Monitor tidak ditemukan.');

        return require $files[0];
    }

    public function test_migrations_alone_create_the_monitor_role_with_a_single_permission(): void
    {
        $this->assertSame(['monitor.view'], Role::findByName('Monitor', 'web')->permissions->pluck('name')->all());
    }

    public function test_migration_adds_the_permission_to_existing_staff_roles_without_touching_others(): void
    {
        $this->seed(RoleSeeder::class);
        Role::findByName('Teknisi', 'web')->syncPermissions(['topology.view']);
        Permission::findByName('monitor.view', 'web')->delete();
        app(PermissionRegistrar::class)->forgetCachedPermissions();

        $migration = $this->monitorRoleMigration();
        $migration->up();
        $migration->up();

        $this->assertEqualsCanonicalizing(['topology.view', 'monitor.view'], Role::findByName('Teknisi', 'web')->permissions->pluck('name')->all());
        $this->assertTrue(Role::findByName('Admin', 'web')->hasPermissionTo('monitor.view'));
        $this->assertTrue(Role::findByName('Owner', 'web')->hasPermissionTo('monitor.view'));
        $this->assertFalse(Role::findByName('Mitra', 'web')->hasPermissionTo('monitor.view'));
        $this->assertSame(1, Role::where('name', 'Monitor')->count());
    }

    public function test_role_names_are_not_listed_as_permissions(): void
    {
        $this->assertContains('monitor.view', Permissions::all());
        $this->assertNotContains('Monitor', Permissions::all());
        $this->assertNotContains('Mitra', Permissions::all());
    }

    public function test_monitor_account_lands_on_the_monitor_after_login(): void
    {
        $user = $this->userWithRole('Monitor');
        $user->update(['password' => 'rahasia-123']);

        $this->get('/dashboard')->assertRedirect('/login');
        $this->post('/login', ['email' => $user->email, 'password' => 'rahasia-123'])->assertRedirect('/monitor');
    }

    /**
     * @return array<string, array{string}>
     */
    public static function closedPages(): array
    {
        return array_map(fn (string $url): array => [$url], ['dashboard' => '/dashboard', 'profil' => '/profil', 'peta' => '/topology', 'jaringan' => '/topology/jaringan', 'pelanggan' => '/customers']);
    }

    #[DataProvider('closedPages')]
    public function test_monitor_account_is_sent_back_from_every_admin_page(string $url): void
    {
        $this->actingAs($this->userWithRole('Monitor'))->get($url)->assertRedirect('/monitor');
        $this->getJson($url)->assertForbidden();
    }

    public function test_monitor_account_cannot_change_its_password(): void
    {
        $user = $this->userWithRole('Monitor');
        $user->update(['password' => 'rahasia-123']);

        $this->actingAs($user)->put('/profil/password', ['current_password' => 'rahasia-123', 'password' => 'diganti-456', 'password_confirmation' => 'diganti-456'])->assertRedirect('/monitor');

        $this->assertTrue(Hash::check('rahasia-123', $user->fresh()->password));
    }

    public function test_forgotten_password_page_sends_no_link_for_a_monitor_account(): void
    {
        Notification::fake();
        $monitor = $this->userWithRole('Monitor');
        $technician = $this->userWithRole('Teknisi');

        foreach ([$monitor, $technician] as $user) {
            $user->update(['phone' => null]);
            $this->post('/lupa-password', ['email' => $user->email])->assertRedirect('/login');
        }

        Notification::assertNothingSentTo($monitor);
        Notification::assertSentTo($technician, ResetPassword::class);
    }

    public function test_only_permitted_roles_open_the_monitor(): void
    {
        $this->get('/monitor')->assertRedirect('/login');

        foreach (['Owner', 'Admin', 'Teknisi', 'Monitor'] as $role) {
            $this->actingAs($this->userWithRole($role))->get('/monitor')->assertOk();
        }

        $this->actingAs($this->mitra())->get('/monitor')->assertForbidden();
    }

    public function test_deactivated_account_is_logged_out_of_the_monitor(): void
    {
        $user = $this->userWithRole('Monitor');
        $user->update(['is_active' => false]);

        $this->actingAs($user)->get('/monitor')->assertRedirect('/login');
        $this->assertGuest();
    }

    public function test_owner_can_create_a_monitor_account(): void
    {
        $this->actingAs($this->owner())->post('/users', ['name' => 'TV Kantor', 'email' => 'tv@example.com', 'role' => 'Monitor', 'password' => 'rahasia-123', 'is_active' => true])->assertSessionDoesntHaveErrors();

        $this->assertTrue(User::firstWhere('email', 'tv@example.com')->isMonitor());
    }
}
