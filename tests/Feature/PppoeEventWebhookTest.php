<?php

namespace Tests\Feature;

use App\Jobs\Network\AnnouncePppoeEventsJob;
use App\Jobs\Notification\SendTelegramMessageJob;
use App\Models\Customer;
use App\Models\Odp;
use App\Models\Package;
use App\Models\Router;
use App\Services\Network\PppoeAnnouncer;
use App\Services\Settings\SettingService;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class PppoeEventWebhookTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    private function enableTelegram(): void
    {
        $settings = new SettingService;
        $settings->set('telegram', 'enabled', '1');
        $settings->set('telegram', 'bot_token', '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZ', encrypted: true);
        $settings->set('telegram', 'chat_id', '-100123456789');
    }

    private function event(Router $router, Customer $customer, string $event): void
    {
        $this->get("/webhooks/pppoe/{$router->id}?token=rahasia-token&event={$event}&user={$customer->pppoe_username}")->assertOk()->assertJson(['success' => true]);
    }

    private function announce(Router $router): void
    {
        (new AnnouncePppoeEventsJob($router))->handle(app(PppoeAnnouncer::class));
    }

    public function test_down_event_marks_the_customer_offline_and_announces_after_a_short_delay(): void
    {
        Queue::fake();
        $this->enableTelegram();
        $router = Router::factory()->create(['name' => 'ATNET', 'webhook_token' => 'rahasia-token']);
        $customer = Customer::factory()->create(['router_id' => $router->id, 'pppoe_online' => true]);

        $this->event($router, $customer, 'down');

        $this->assertFalse($customer->fresh()->pppoe_online);
        Queue::assertPushed(AnnouncePppoeEventsJob::class, 1);
        Queue::assertNotPushed(SendTelegramMessageJob::class);

        $this->announce($router);

        Queue::assertPushed(SendTelegramMessageJob::class, fn ($job) => str_contains($job->text, 'PELANGGAN TERPUTUS') && str_contains($job->text, 'Nama: '.$customer->name) && str_contains($job->text, 'ATNET'));
    }

    public function test_a_session_that_reconnects_within_seconds_is_still_reported_both_ways(): void
    {
        Queue::fake();
        $this->enableTelegram();
        $router = Router::factory()->create(['webhook_token' => 'rahasia-token']);
        $customer = Customer::factory()->create(['router_id' => $router->id, 'pppoe_online' => true, 'pppoe_changed_at' => now()->subHour()]);

        $this->event($router, $customer, 'down');
        $this->travel(8)->seconds();
        $this->event($router, $customer, 'up');
        $this->announce($router);

        $this->assertTrue($customer->fresh()->pppoe_online);
        Queue::assertPushed(SendTelegramMessageJob::class, 2);
        Queue::assertPushed(SendTelegramMessageJob::class, fn ($job) => str_contains($job->text, 'PELANGGAN TERSAMBUNG KEMBALI') && str_contains($job->text, 'Lama putus: ±8 detik'));
    }

    public function test_messages_carry_the_customer_details_and_session_ip(): void
    {
        Queue::fake();
        $this->enableTelegram();
        $router = Router::factory()->create(['name' => 'ATNET', 'webhook_token' => 'rahasia-token']);
        $odp = Odp::factory()->create(['router_id' => $router->id, 'code' => 'ODP-01', 'name' => 'Tiang A']);
        $package = Package::factory()->create(['router_id' => $router->id, 'name' => 'Home 10 Mbps']);
        $customer = Customer::factory()->create([
            'router_id' => $router->id, 'odp_id' => $odp->id, 'odp_port' => 3, 'package_id' => $package->id,
            'name' => 'Salsa', 'address' => 'Jl. Mawar 5', 'village' => 'Sukamaju', 'whatsapp' => '6281234567890',
            'pppoe_online' => true,
        ]);

        $this->event($router, $customer, 'down');
        $this->get("/webhooks/pppoe/{$router->id}?token=rahasia-token&event=up&user={$customer->pppoe_username}&ip=10.10.0.9")->assertOk();
        $this->announce($router);

        foreach (['Nama: Salsa', "PPPoE: {$customer->pppoe_username}", 'Paket: Home 10 Mbps', 'Router: ATNET', 'ODP: ODP-01 · Tiang A (port 3)', 'Alamat: Jl. Mawar 5, Sukamaju', 'WhatsApp: 6281234567890'] as $line) {
            Queue::assertPushed(SendTelegramMessageJob::class, fn ($job) => str_contains($job->text, 'PELANGGAN TERPUTUS') && str_contains($job->text, $line));
        }

        Queue::assertPushed(SendTelegramMessageJob::class, fn ($job) => str_contains($job->text, 'PELANGGAN TERSAMBUNG KEMBALI') && str_contains($job->text, 'IP: 10.10.0.9') && str_contains($job->text, 'Lama putus:') && str_contains($job->text, 'WIB'));
        $this->assertSame('10.10.0.9', $customer->fresh()->pppoe_address);
    }

    public function test_repeated_or_unknown_state_events_do_not_announce_again(): void
    {
        Queue::fake();
        $this->enableTelegram();
        $router = Router::factory()->create(['webhook_token' => 'rahasia-token']);
        $customer = Customer::factory()->create(['router_id' => $router->id, 'pppoe_online' => true]);
        $fresh = Customer::factory()->create(['router_id' => $router->id, 'pppoe_online' => null]);

        $this->event($router, $customer, 'down');
        $this->event($router, $customer, 'down');
        $this->event($router, $fresh, 'up');
        $this->announce($router);

        Queue::assertPushed(SendTelegramMessageJob::class, 1);
        $this->assertTrue($fresh->fresh()->pppoe_online);
    }

    public function test_the_same_customer_is_not_announced_twice_in_a_short_window(): void
    {
        Queue::fake();
        $this->enableTelegram();
        $router = Router::factory()->create();
        $customers = Customer::factory()->count(2)->create(['router_id' => $router->id]);
        $announcer = app(PppoeAnnouncer::class);

        $announcer->announce($router, new Collection($customers->all()), new Collection);
        $announcer->announce($router, new Collection($customers->all()), new Collection);

        Queue::assertPushed(SendTelegramMessageJob::class, 2);

        $this->travel(31)->seconds();
        $announcer->announce($router, new Collection($customers->all()), new Collection);

        Queue::assertPushed(SendTelegramMessageJob::class, 4);
    }

    public function test_many_events_at_once_are_summarised(): void
    {
        Queue::fake();
        $this->enableTelegram();
        $router = Router::factory()->create(['name' => 'ATNET', 'webhook_token' => 'rahasia-token']);

        foreach (Customer::factory()->count(3)->create(['router_id' => $router->id, 'pppoe_online' => true]) as $customer) {
            $this->event($router, $customer, 'down');
        }

        Queue::assertPushed(AnnouncePppoeEventsJob::class, 1);
        $this->announce($router);

        Queue::assertPushed(SendTelegramMessageJob::class, 1);
        Queue::assertPushed(SendTelegramMessageJob::class, fn ($job) => str_contains($job->text, '3 PELANGGAN TERPUTUS BERSAMAAN'));
    }

    public function test_wrong_token_is_rejected(): void
    {
        Queue::fake();
        $router = Router::factory()->create(['webhook_token' => 'rahasia-token']);
        $customer = Customer::factory()->create(['router_id' => $router->id]);

        $this->get("/webhooks/pppoe/{$router->id}?token=salah&event=up&user={$customer->pppoe_username}")->assertForbidden();
        $this->get("/webhooks/pppoe/{$router->id}?event=up&user={$customer->pppoe_username}")->assertForbidden();

        Queue::assertNothingPushed();
    }

    public function test_unknown_user_or_invalid_event_does_not_queue_anything(): void
    {
        Queue::fake();
        $router = Router::factory()->create(['webhook_token' => 'rahasia-token']);
        $other = Customer::factory()->create();

        $this->get("/webhooks/pppoe/{$router->id}?token=rahasia-token&event=up&user={$other->pppoe_username}")->assertOk();
        $this->get("/webhooks/pppoe/{$router->id}?token=rahasia-token&event=boom&user=x")->assertStatus(422);

        Queue::assertNothingPushed();
    }

    public function test_admin_can_fetch_the_up_and_down_scripts(): void
    {
        $router = Router::factory()->create(['webhook_token' => 'rahasia-token']);

        $scripts = $this->actingAs($this->owner())->getJson("/routers/{$router->id}/pppoe-scripts")->assertOk()->json();

        $this->assertStringContainsString("/webhooks/pppoe/{$router->id}?token=rahasia-token&event=up&user=", $scripts['up']);
        $this->assertStringContainsString('event=down', $scripts['down']);
        $this->assertStringContainsString('/tool fetch', $scripts['down']);
    }
}
