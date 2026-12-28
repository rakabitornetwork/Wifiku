<?php

namespace Tests\Feature\Monitor;

use App\Enums\CustomerStatus;
use App\Enums\OutageStatus;
use App\Enums\RouterStatus;
use App\Models\Customer;
use App\Models\Odp;
use App\Models\Outage;
use App\Models\Router;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class MonitorDataTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->travelTo('2026-12-28T13:45:00+00:00');
    }

    /**
     * @return array<string, mixed>
     */
    private function monitorProps(): array
    {
        return $this->actingAs($this->userWithRole('Monitor'))->get('/monitor')->assertOk()->viewData('page')['props'];
    }

    private function droppedCustomers(Router $router, int $count, int $minutesAgo, CustomerStatus $status = CustomerStatus::Active, int $createdMinutesAgo = 1440): void
    {
        Customer::factory()->count($count)->for($router)->create(['status' => $status, 'created_at' => now()->subMinutes($createdMinutesAgo)])
            ->each(fn (Customer $customer) => $customer->forceFill(['pppoe_online' => false, 'pppoe_changed_at' => now()->subMinutes($minutesAgo)])->save());
    }

    public function test_customer_identity_and_outage_titles_never_reach_the_page(): void
    {
        $odp = Odp::factory()->create(['name' => 'Depan rumah Pak Rahasia']);
        Customer::factory()->create(['router_id' => $odp->router_id, 'odp_id' => $odp->id, 'name' => 'Nama Rahasia', 'customer_code' => 'KODE-RAHASIA', 'whatsapp' => '6281299998888', 'address' => 'Alamat Rahasia']);
        Outage::factory()->for($odp)->create(['title' => 'Kabel depan rumah Nama Rahasia']);

        $response = $this->actingAs($this->userWithRole('Monitor'))->get('/monitor');

        $this->assertSame(['id', 'status', 'online', 'router_id', 'odp_id'], array_keys($response->viewData('page')['props']['customers'][0]));
        foreach (['Rahasia', 'KODE-RAHASIA', '6281299998888'] as $secret) {
            $response->assertDontSee($secret, false);
        }
    }

    public function test_offline_router_is_one_alert_and_its_customers_are_not_counted_again(): void
    {
        $router = Router::factory()->create(['name' => 'POP A', 'status' => RouterStatus::Offline, 'offline_since' => now()->subMinutes(14)]);
        $this->droppedCustomers($router, 6, 3);

        $this->assertSame(
            [['type' => 'router_down', 'router_id' => $router->id, 'label' => 'POP A', 'count' => null, 'since' => '2026-12-28T13:31:00+00:00']],
            $this->monitorProps()['alerts'],
        );
    }

    public function test_five_active_customers_dropping_within_ten_minutes_is_an_alert(): void
    {
        $router = Router::factory()->create(['name' => 'POP B', 'status' => RouterStatus::Online]);
        $this->droppedCustomers($router, 5, 9);

        $this->assertSame(
            [['type' => 'mass_drop', 'router_id' => $router->id, 'label' => 'POP B', 'count' => 5, 'since' => '2026-12-28T13:36:00+00:00']],
            $this->monitorProps()['alerts'],
        );
    }

    public function test_few_old_or_isolated_drops_are_not_an_alert(): void
    {
        $this->droppedCustomers(Router::factory()->create(['status' => RouterStatus::Online]), 4, 2);
        $this->droppedCustomers(Router::factory()->create(['status' => RouterStatus::Online]), 6, 11);
        $this->droppedCustomers(Router::factory()->create(['status' => RouterStatus::Online]), 6, 2, CustomerStatus::Isolated);

        $this->assertSame([], $this->monitorProps()['alerts']);
    }

    public function test_newly_imported_customers_who_were_never_online_are_not_a_mass_drop(): void
    {
        $this->droppedCustomers(Router::factory()->create(['status' => RouterStatus::Online]), 6, 1, createdMinutesAgo: 2);

        $this->assertSame([], $this->monitorProps()['alerts']);
    }

    public function test_open_outages_are_listed_by_odp_code_newest_problem_first(): void
    {
        $odp = Odp::factory()->create(['code' => 'ODP-07']);
        Outage::factory()->for($odp)->create(['status' => OutageStatus::Open, 'created_at' => now()->subHour()]);
        Outage::factory()->for($odp)->create(['status' => OutageStatus::Resolved]);
        $router = Router::factory()->create(['status' => RouterStatus::Offline, 'offline_since' => now()->subMinutes(5)]);

        $alerts = $this->monitorProps()['alerts'];

        $this->assertSame(['router_down', 'odp_outage'], array_column($alerts, 'type'));
        $this->assertSame(['ODP-07', $odp->router_id], [$alerts[1]['label'], $alerts[1]['router_id']]);
        $this->assertSame($router->id, $alerts[0]['router_id']);
    }

    public function test_times_let_the_screen_notice_stale_data(): void
    {
        $this->assertNull($this->monitorProps()['last_router_check_at']);

        Router::factory()->create(['last_checked_at' => now()->subMinutes(40)]);
        Router::factory()->create(['last_checked_at' => now()->subMinutes(20)]);
        $props = $this->monitorProps();

        $this->assertSame('2026-12-28T13:45:00+00:00', $props['generated_at']);
        $this->assertSame('2026-12-28T13:25:00+00:00', $props['last_router_check_at']);
    }
}
