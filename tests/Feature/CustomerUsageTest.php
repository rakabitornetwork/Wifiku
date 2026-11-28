<?php

namespace Tests\Feature;

use App\Actions\Router\RecordPppoeUsage;
use App\Enums\CustomerStatus;
use App\Models\Customer;
use App\Models\CustomerDailyUsage;
use App\Models\CustomerUsage;
use App\Models\Router;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Concerns\CreatesUsers;
use Tests\Support\FakesRouterOs;
use Tests\TestCase;

class CustomerUsageTest extends TestCase
{
    use CreatesUsers;
    use FakesRouterOs;
    use RefreshDatabase;

    private Router $router;

    private Customer $customer;

    protected function setUp(): void
    {
        parent::setUp();

        $this->router = Router::factory()->create();
        $this->customer = Customer::factory()->create(['router_id' => $this->router->id, 'status' => CustomerStatus::Active, 'pppoe_username' => 'salsa@net']);
    }

    private function counters(?int $rx, ?int $tx = null): void
    {
        $this->fakeRouterOs($this->router)->tables['/interface'] = $rx === null ? [] : [
            ['name' => '<pppoe-salsa@net>', 'type' => 'pppoe-in', 'rx-byte' => (string) $rx, 'tx-byte' => (string) ($tx ?? 0)],
            ['name' => 'ether1', 'type' => 'ether', 'rx-byte' => '999999999', 'tx-byte' => '999999999'],
        ];
    }

    private function poll(): void
    {
        app(RecordPppoeUsage::class)->handle($this->router);
    }

    private function usage(): CustomerUsage
    {
        return CustomerUsage::query()->where('customer_id', $this->customer->id)->where('month', CustomerUsage::currentMonth())->firstOrFail();
    }

    public function test_first_reading_only_stores_a_baseline(): void
    {
        $this->counters(5_000, 90_000);
        $this->poll();

        $this->assertSame(0, $this->usage()->download_bytes);
        $this->assertSame(5_000, $this->usage()->last_rx_byte);
    }

    public function test_later_readings_add_the_difference_with_download_being_tx(): void
    {
        $this->counters(1_000, 10_000);
        $this->poll();
        $this->counters(3_000, 50_000);
        $this->poll();

        $this->assertSame(40_000, $this->usage()->download_bytes);
        $this->assertSame(2_000, $this->usage()->upload_bytes);
    }

    public function test_a_new_session_counts_its_whole_counter_after_the_old_one_ended(): void
    {
        $this->counters(1_000, 10_000);
        $this->poll();
        $this->counters(4_000, 20_000);
        $this->poll();
        $this->counters(null);
        $this->poll();

        $this->assertNull($this->usage()->last_rx_byte);

        $this->counters(700, 3_000);
        $this->poll();

        $this->assertSame(10_000 + 3_000, $this->usage()->download_bytes);
        $this->assertSame(3_000 + 700, $this->usage()->upload_bytes);
    }

    public function test_a_counter_lower_than_the_last_one_is_treated_as_a_reconnected_session(): void
    {
        $this->counters(9_000, 90_000);
        $this->poll();
        $this->counters(500, 2_000);
        $this->poll();

        $this->assertSame(2_000, $this->usage()->download_bytes);
        $this->assertSame(500, $this->usage()->upload_bytes);
    }

    public function test_usage_starts_from_zero_on_the_first_of_each_month_and_keeps_history(): void
    {
        $this->travelTo(now(CustomerUsage::TIMEZONE)->setDate(2026, 11, 30)->setTime(23, 58));
        $this->counters(1_000, 10_000);
        $this->poll();
        $this->counters(2_000, 30_000);
        $this->poll();
        $this->assertSame(20_000, $this->usage()->download_bytes);

        $this->travelTo(now(CustomerUsage::TIMEZONE)->setDate(2026, 12, 1)->setTime(0, 2));
        $this->counters(2_500, 35_000);
        $this->poll();

        $this->assertSame(5_000, $this->usage()->download_bytes);
        $this->assertSame(500, $this->usage()->upload_bytes);
        $this->assertSame(2, CustomerUsage::query()->where('customer_id', $this->customer->id)->count());
        $this->assertSame(20_000, CustomerUsage::query()->where('month', '2026-11-01')->value('download_bytes'));
    }

    public function test_customer_list_includes_this_months_usage(): void
    {
        CustomerUsage::create(['customer_id' => $this->customer->id, 'month' => CustomerUsage::currentMonth(), 'download_bytes' => 1_500, 'upload_bytes' => 300]);
        CustomerUsage::create(['customer_id' => $this->customer->id, 'month' => '2020-01-01', 'download_bytes' => 999, 'upload_bytes' => 999]);

        $this->actingAs($this->owner())->get('/customers')->assertInertia(fn (Assert $page) => $page
            ->where('customers.data.0.usage.download', 1_500)
            ->where('customers.data.0.usage.upload', 300));
    }

    public function test_customer_list_can_be_sorted_by_this_months_usage(): void
    {
        $month = CustomerUsage::currentMonth();
        $heavy = Customer::factory()->create(['name' => 'Berat']);
        $light = Customer::factory()->create(['name' => 'Ringan']);
        CustomerUsage::create(['customer_id' => $heavy->id, 'month' => $month, 'download_bytes' => 9_000, 'upload_bytes' => 1_000]);
        CustomerUsage::create(['customer_id' => $light->id, 'month' => $month, 'download_bytes' => 100, 'upload_bytes' => 50]);
        CustomerUsage::create(['customer_id' => $light->id, 'month' => '2020-01-01', 'download_bytes' => 99_999_999, 'upload_bytes' => 0]);

        $desc = $this->actingAs($this->owner())->get('/customers?sort=usage&direction=desc');
        $desc->assertInertia(fn (Assert $page) => $page->where('customers.data.0.name', 'Berat')->where('customers.data.1.name', 'Ringan'));

        $asc = $this->actingAs($this->owner())->get('/customers?sort=usage&direction=asc');
        $asc->assertInertia(fn (Assert $page) => $page->where('customers.data.2.name', 'Berat')->where('customers.data.1.name', 'Ringan'));
    }

    public function test_live_traffic_reads_the_customers_own_pppoe_interface(): void
    {
        $fake = $this->fakeRouterOs($this->router);
        $fake->responses['/interface/monitor-traffic'] = [['rx-bits-per-second' => '2000000', 'tx-bits-per-second' => '9000000', 'rx-packets-per-second' => '10', 'tx-packets-per-second' => '20']];

        $this->actingAs($this->owner())->getJson("/customers/{$this->customer->id}/traffic")
            ->assertOk()->assertJson(['rx_bps' => 2_000_000, 'tx_bps' => 9_000_000, 'interface' => '<pppoe-salsa@net>']);

        $this->assertSame('<pppoe-salsa@net>', collect($fake->commands)->firstWhere('path', '/interface/monitor-traffic')['attributes']['interface']);
    }

    public function test_daily_usage_accumulates_per_day_in_wib(): void
    {
        $this->travelTo(now(CustomerUsage::TIMEZONE)->setDate(2026, 11, 29)->setTime(23, 58));
        $this->counters(1_000, 10_000);
        $this->poll();
        $this->counters(2_000, 30_000);
        $this->poll();

        $this->travelTo(now(CustomerUsage::TIMEZONE)->setDate(2026, 11, 30)->setTime(0, 1));
        $this->counters(2_500, 40_000);
        $this->poll();

        $this->assertSame(20_000, CustomerDailyUsage::where('date', '2026-11-29')->value('download_bytes'));
        $this->assertSame(10_000, CustomerDailyUsage::where('date', '2026-11-30')->value('download_bytes'));
    }

    public function test_dashboard_ranks_highest_and_lowest_usage_per_period_and_skips_idle_customers(): void
    {
        $today = CustomerDailyUsage::today();
        $names = ['Besar' => 900, 'Sedang' => 500, 'Kecil' => 100];

        foreach ($names as $name => $bytes) {
            $customer = Customer::factory()->create(['router_id' => $this->router->id, 'status' => CustomerStatus::Active, 'name' => $name]);
            CustomerDailyUsage::create(['customer_id' => $customer->id, 'date' => $today, 'download_bytes' => $bytes, 'upload_bytes' => 10]);
            CustomerDailyUsage::create(['customer_id' => $customer->id, 'date' => '2020-01-01', 'download_bytes' => 99_999, 'upload_bytes' => 0]);
            CustomerUsage::create(['customer_id' => $customer->id, 'month' => CustomerUsage::currentMonth(), 'download_bytes' => $bytes * 10, 'upload_bytes' => 0]);
        }

        $this->actingAs($this->owner())->get('/dashboard')->assertInertia(fn (Assert $page) => $page
            ->where('widgets.usage_ranking.day.top.0.name', 'Besar')
            ->where('widgets.usage_ranking.day.top.0.total', 910)
            ->where('widgets.usage_ranking.day.bottom.0.name', 'Kecil')
            ->has('widgets.usage_ranking.day.top', 3)
            ->where('widgets.usage_ranking.day.idle', 1)
            ->where('widgets.usage_ranking.week.top.0.name', 'Besar')
            ->where('widgets.usage_ranking.month.top.0.total', 9_000)
            ->where('widgets.usage_ranking.month.bottom.0.name', 'Kecil'));
    }
}
