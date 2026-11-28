<?php

namespace Tests\Feature;

use App\Enums\CustomerStatus;
use App\Enums\RouterStatus;
use App\Models\Customer;
use App\Models\Router;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class CustomerOfflinePageTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    public function test_lists_only_active_offline_customers_on_reachable_routers_newest_first(): void
    {
        $up = Router::factory()->create(['name' => 'Router Hidup', 'status' => RouterStatus::Online]);
        $down = Router::factory()->create(['status' => RouterStatus::Offline]);
        $older = Customer::factory()->create(['router_id' => $up->id, 'pppoe_online' => false, 'pppoe_changed_at' => now()->subHour()]);
        $newer = Customer::factory()->create(['router_id' => $up->id, 'pppoe_online' => false, 'pppoe_changed_at' => now()->subMinutes(3)]);
        Customer::factory()->create(['router_id' => $up->id, 'pppoe_online' => true]);
        Customer::factory()->create(['router_id' => $up->id, 'pppoe_online' => false, 'status' => CustomerStatus::Isolated]);
        Customer::factory()->create(['router_id' => $down->id, 'pppoe_online' => false]);

        $this->actingAs($this->owner())->get('/customers/offline')->assertOk()->assertInertia(fn (Assert $page) => $page
            ->component('Customers/Offline')
            ->where('summary.offline', 2)
            ->where('summary.tracked', 3)
            ->where('summary.unreachable_routers', 1)
            ->has('customers.data', 2)
            ->where('customers.data.0.customer_code', $newer->customer_code)
            ->where('customers.data.1.customer_code', $older->customer_code)
            ->where('customers.data.0.router', 'Router Hidup'));
    }

    public function test_filters_by_router_and_search(): void
    {
        $a = Router::factory()->create(['status' => RouterStatus::Online]);
        $b = Router::factory()->create(['status' => RouterStatus::Online]);
        Customer::factory()->create(['router_id' => $a->id, 'name' => 'Budi Santoso', 'pppoe_online' => false]);
        Customer::factory()->create(['router_id' => $b->id, 'name' => 'Siti Aminah', 'pppoe_online' => false]);

        $this->actingAs($this->owner())->get("/customers/offline?router_id={$b->id}")->assertInertia(fn (Assert $page) => $page
            ->has('customers.data', 1)
            ->where('customers.data.0.name', 'Siti Aminah'));

        $this->actingAs($this->owner())->get('/customers/offline?search=budi')->assertInertia(fn (Assert $page) => $page
            ->has('customers.data', 1)
            ->where('customers.data.0.name', 'Budi Santoso'));
    }

    public function test_requires_customers_view_permission(): void
    {
        $this->get('/customers/offline')->assertRedirect('/login');
    }
}
