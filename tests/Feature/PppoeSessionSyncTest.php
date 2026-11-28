<?php

namespace Tests\Feature;

use App\Actions\Router\SyncPppoeSessions;
use App\Enums\CustomerStatus;
use App\Enums\RouterStatus;
use App\Jobs\Notification\SendTelegramMessageJob;
use App\Models\Customer;
use App\Models\Router;
use App\Services\Settings\SettingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Concerns\CreatesUsers;
use Tests\Support\FakesRouterOs;
use Tests\TestCase;

class PppoeSessionSyncTest extends TestCase
{
    use CreatesUsers;
    use FakesRouterOs;
    use RefreshDatabase;

    private function enableTelegram(): void
    {
        $settings = new SettingService;
        $settings->set('telegram', 'enabled', '1');
        $settings->set('telegram', 'bot_token', '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZ', encrypted: true);
        $settings->set('telegram', 'chat_id', '-100123456789');
    }

    /**
     * @param  list<string>  $usernames
     */
    private function activeOnRouter(Router $router, array $usernames): void
    {
        $this->fakeRouterOs($router)->tables['/ppp/active'] = array_map(
            fn (string $name): array => ['name' => $name, 'address' => '10.10.0.5', 'uptime' => '1h'],
            $usernames,
        );
    }

    /**
     * @return list<Customer>
     */
    private function customers(Router $router, int $count, array $attributes = []): array
    {
        return Customer::factory()->count($count)->create(['router_id' => $router->id, 'status' => CustomerStatus::Active, 'updated_at' => now()->subHour(), ...$attributes])->all();
    }

    public function test_first_read_stores_state_without_alerting(): void
    {
        Queue::fake();
        $this->enableTelegram();
        $router = Router::factory()->create();
        [$online, $offline] = $this->customers($router, 2);
        $this->activeOnRouter($router, [$online->pppoe_username]);

        $dropped = app(SyncPppoeSessions::class)->handle($router);

        $this->assertSame(0, $dropped);
        $this->assertTrue($online->fresh()->pppoe_online);
        $this->assertSame('10.10.0.5', $online->fresh()->pppoe_address);
        $this->assertFalse($offline->fresh()->pppoe_online);
        Queue::assertNotPushed(SendTelegramMessageJob::class);
    }

    public function test_sync_does_not_touch_updated_at(): void
    {
        $router = Router::factory()->create();
        [$customer] = $this->customers($router, 1);
        $before = $customer->fresh()->updated_at;
        $this->activeOnRouter($router, [$customer->pppoe_username]);

        app(SyncPppoeSessions::class)->handle($router);

        $this->assertTrue($customer->fresh()->updated_at->equalTo($before));
    }

    public function test_mass_drop_sends_one_telegram_alert(): void
    {
        Queue::fake();
        $this->enableTelegram();
        $router = Router::factory()->create(['name' => 'ATNET']);
        $customers = $this->customers($router, 3, ['pppoe_online' => true]);
        $this->activeOnRouter($router, []);

        $this->assertSame(3, app(SyncPppoeSessions::class)->handle($router));
        $this->assertFalse($customers[0]->fresh()->pppoe_online);
        $this->assertNotNull($customers[0]->fresh()->pppoe_changed_at);
        Queue::assertPushed(SendTelegramMessageJob::class, fn ($job) => str_contains($job->text, '3 PELANGGAN TERPUTUS BERSAMAAN') && str_contains($job->text, 'ATNET'));

        Queue::fake();
        $this->assertSame(0, app(SyncPppoeSessions::class)->handle($router));
        Queue::assertNotPushed(SendTelegramMessageJob::class);
    }

    public function test_small_drop_sends_one_message_per_customer(): void
    {
        Queue::fake();
        $this->enableTelegram();
        $router = Router::factory()->create(['name' => 'ATNET']);
        [$first] = $this->customers($router, 2, ['pppoe_online' => true]);
        $this->activeOnRouter($router, []);

        $this->assertSame(2, app(SyncPppoeSessions::class)->handle($router));

        Queue::assertPushed(SendTelegramMessageJob::class, 2);
        Queue::assertPushed(SendTelegramMessageJob::class, fn ($job) => str_contains($job->text, 'PELANGGAN TERPUTUS') && str_contains($job->text, 'Nama: '.$first->name) && str_contains($job->text, 'ATNET'));
    }

    public function test_reconnect_message_includes_how_long_the_customer_was_down(): void
    {
        Queue::fake();
        $this->enableTelegram();
        $router = Router::factory()->create();
        [$customer] = $this->customers($router, 1, ['pppoe_online' => false, 'pppoe_changed_at' => now()->subMinutes(12)]);
        $this->activeOnRouter($router, [$customer->pppoe_username]);

        app(SyncPppoeSessions::class)->handle($router);

        Queue::assertPushed(SendTelegramMessageJob::class, fn ($job) => str_contains($job->text, 'PELANGGAN TERSAMBUNG KEMBALI') && str_contains($job->text, 'Nama: '.$customer->name) && str_contains($job->text, 'Lama putus: ±12 menit'));
        $this->assertTrue($customer->fresh()->pppoe_online);
    }

    public function test_mass_reconnect_is_summarised(): void
    {
        Queue::fake();
        $this->enableTelegram();
        $router = Router::factory()->create(['name' => 'ATNET']);
        $customers = $this->customers($router, 3, ['pppoe_online' => false, 'pppoe_changed_at' => now()->subMinutes(5)]);
        $this->activeOnRouter($router, array_map(fn (Customer $customer): string => $customer->pppoe_username, $customers));

        app(SyncPppoeSessions::class)->handle($router);

        Queue::assertPushed(SendTelegramMessageJob::class, 1);
        Queue::assertPushed(SendTelegramMessageJob::class, fn ($job) => str_contains($job->text, '3 PELANGGAN TERSAMBUNG KEMBALI'));
    }

    public function test_disabled_switch_sends_nothing(): void
    {
        Queue::fake();
        $this->enableTelegram();
        (new SettingService)->set('telegram', 'alert_pppoe', '0');
        $router = Router::factory()->create();
        $this->customers($router, 3, ['pppoe_online' => true]);
        $this->customers($router, 1, ['pppoe_online' => false]);
        $this->activeOnRouter($router, []);

        app(SyncPppoeSessions::class)->handle($router);

        Queue::assertNotPushed(SendTelegramMessageJob::class);
    }

    public function test_isolated_customers_are_tracked_but_never_alerted(): void
    {
        Queue::fake();
        $this->enableTelegram();
        $router = Router::factory()->create();
        $this->customers($router, 3, ['status' => CustomerStatus::Isolated, 'pppoe_online' => true]);
        $this->activeOnRouter($router, []);

        $this->assertSame(0, app(SyncPppoeSessions::class)->handle($router));
        Queue::assertNotPushed(SendTelegramMessageJob::class);
    }

    public function test_dashboard_widget_lists_offline_customers_on_reachable_routers_only(): void
    {
        $up = Router::factory()->create(['name' => 'Router Hidup', 'status' => RouterStatus::Online]);
        $down = Router::factory()->create(['name' => 'Router Mati', 'status' => RouterStatus::Offline]);
        $this->customers($up, 2, ['pppoe_online' => true]);
        [$lost] = $this->customers($up, 1, ['pppoe_online' => false, 'pppoe_changed_at' => now()->subMinutes(5)]);
        $this->customers($down, 2, ['pppoe_online' => false]);
        $this->customers($up, 1);

        $this->actingAs($this->owner())->get('/dashboard')->assertOk()->assertInertia(fn (Assert $page) => $page
            ->where('widgets.pppoe_offline.tracked', 3)
            ->where('widgets.pppoe_offline.offline', 1)
            ->where('widgets.pppoe_offline.routers.0.name', 'Router Hidup')
            ->where('widgets.pppoe_offline.items.0.code', $lost->customer_code));
    }
}
