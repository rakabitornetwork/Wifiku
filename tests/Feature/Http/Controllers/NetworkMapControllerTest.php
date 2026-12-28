<?php

namespace Tests\Feature\Http\Controllers;

use App\Enums\CustomerStatus;
use App\Enums\RouterStatus;
use App\Models\Customer;
use App\Models\Router;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class NetworkMapControllerTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    public function test_network_page_lists_active_and_isolated_customers_only(): void
    {
        Customer::factory()->create(['status' => CustomerStatus::Active]);
        Customer::factory()->create(['status' => CustomerStatus::Isolated]);
        Customer::factory()->create(['status' => CustomerStatus::Inactive]);

        $this->actingAs($this->admin())->get('/topology/jaringan')->assertInertia(
            fn (Assert $page) => $page->component('Topology/Network')->has('customers', 2)->has('routers', 3)->has('odps', 0),
        );
    }

    public function test_customer_payload_has_only_the_minimum_fields(): void
    {
        Customer::factory()->create();

        $props = $this->actingAs($this->admin())->get('/topology/jaringan')->viewData('page')['props'];

        $this->assertSame(['id', 'customer_code', 'name', 'status', 'online', 'router_id', 'odp_id'], array_keys($props['customers'][0]));
        $this->assertSame(['id', 'name', 'status'], array_keys($props['routers'][0]));
    }

    public function test_online_is_unknown_when_the_router_is_offline(): void
    {
        $router = Router::factory()->create(['status' => RouterStatus::Offline]);
        Customer::factory()->for($router)->create()->forceFill(['pppoe_online' => true])->save();

        $this->actingAs($this->admin())->get('/topology/jaringan')->assertInertia(
            fn (Assert $page) => $page->where('customers.0.online', null)->where('customers.0.router_id', $router->id)->where('routers.0.status', 'offline'),
        );
    }

    public function test_customer_of_a_deleted_router_is_still_listed_without_router(): void
    {
        $customer = Customer::factory()->create();
        $customer->router->delete();

        $this->actingAs($this->admin())->get('/topology/jaringan')->assertInertia(
            fn (Assert $page) => $page->has('customers', 1)->where('customers.0.router_id', null)->where('customers.0.online', null)->has('routers', 0),
        );
    }

    public function test_technician_can_open_it_and_guests_cannot(): void
    {
        $this->get('/topology/jaringan')->assertRedirect('/login');
        $this->actingAs($this->userWithRole('Teknisi'))->get('/topology/jaringan')->assertOk();
    }
}
