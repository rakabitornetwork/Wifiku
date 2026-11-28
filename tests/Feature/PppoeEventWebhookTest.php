<?php

namespace Tests\Feature;

use App\Jobs\Network\SyncPppoeSessionsJob;
use App\Models\Customer;
use App\Models\Router;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Queue;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class PppoeEventWebhookTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    public function test_valid_event_for_a_customer_queues_a_resync_of_that_router(): void
    {
        Queue::fake();
        $router = Router::factory()->create(['webhook_token' => 'rahasia-token']);
        $customer = Customer::factory()->create(['router_id' => $router->id]);

        $this->get("/webhooks/pppoe/{$router->id}?token=rahasia-token&event=down&user={$customer->pppoe_username}")
            ->assertOk()->assertJson(['success' => true]);

        Queue::assertPushed(SyncPppoeSessionsJob::class, fn ($job) => $job->router->is($router));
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
