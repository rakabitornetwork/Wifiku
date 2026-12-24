<?php

namespace Tests\Feature\Http\Controllers;

use App\Enums\AssetType;
use App\Enums\CustomerStatus;
use App\Enums\InvoiceStatus;
use App\Enums\OutageStatus;
use App\Enums\RouterStatus;
use App\Models\Asset;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Odp;
use App\Models\Outage;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class TopologyControllerTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    public function test_reports_port_usage_and_open_outages_per_odp(): void
    {
        $odp = Odp::factory()->create(['total_ports' => 8]);
        Customer::factory()->count(3)->create(['odp_id' => $odp->id, 'router_id' => $odp->router_id]);
        Outage::factory()->for($odp)->create(['status' => OutageStatus::Open]);
        Outage::factory()->for($odp)->create(['status' => OutageStatus::Resolved]);

        $this->actingAs($this->userWithRole('Teknisi'))->get('/topology')->assertInertia(
            fn (Assert $page) => $page->component('Topology/Index')->where('odps.0.customers_count', 3)->where('odps.0.open_outages_count', 1)->has('odps.0.router'),
        );
    }

    public function test_map_pins_only_customers_with_coordinates_who_are_not_inactive(): void
    {
        $odp = Odp::factory()->create();
        Customer::factory()->create(['odp_id' => $odp->id, 'latitude' => -7.25, 'longitude' => 112.75, 'name' => 'Terlihat']);
        Customer::factory()->create(['latitude' => -7.3, 'longitude' => 112.8, 'status' => CustomerStatus::Isolated, 'name' => 'Isolir']);
        Customer::factory()->create(['latitude' => -7.3, 'longitude' => 112.8, 'status' => CustomerStatus::Inactive]);
        Customer::factory()->create(['latitude' => null, 'longitude' => null]);

        $this->actingAs($this->admin())->get('/topology')->assertInertia(
            fn (Assert $page) => $page->has('customers', 2)->where('customers.0.odp_id', $odp->id)->missing('customers.0.whatsapp')->missing('customers.0.address'),
        );
    }

    public function test_map_pins_carry_online_state_only_while_router_is_reachable(): void
    {
        $reachable = Customer::factory()->create(['latitude' => -7.25, 'longitude' => 112.75, 'pppoe_online' => false]);
        $unreachable = Customer::factory()->create(['latitude' => -7.3, 'longitude' => 112.8, 'pppoe_online' => true]);
        $reachable->router->update(['status' => RouterStatus::Online]);
        $unreachable->router->update(['status' => RouterStatus::Offline]);

        $this->actingAs($this->admin())->get('/topology')->assertInertia(
            fn (Assert $page) => $page->where('customers.0.online', false)->where('customers.1.online', null)->missing('customers.0.router'),
        );
    }

    public function test_customer_popup_summary_includes_outstanding_bills_and_ont(): void
    {
        $customer = Customer::factory()->create(['whatsapp' => '081234567890', 'pppoe_online' => true]);
        $customer->router->update(['status' => RouterStatus::Online]);
        Asset::factory()->create(['customer_id' => $customer->id, 'type' => AssetType::Ont, 'serial_number' => 'ZTEG123', 'last_rx_power' => -21.5]);
        Invoice::factory()->for($customer)->create(['status' => InvoiceStatus::Unpaid, 'period_start' => '2026-12-01', 'total' => 150000, 'amount_paid' => 0, 'due_date' => '2026-12-10']);
        Invoice::factory()->for($customer)->create(['status' => InvoiceStatus::Partial, 'period_start' => '2026-11-01', 'total' => 150000, 'amount_paid' => 50000, 'due_date' => '2026-11-10']);
        Invoice::factory()->for($customer)->create(['status' => InvoiceStatus::Paid, 'period_start' => '2026-10-01', 'total' => 150000, 'amount_paid' => 150000]);

        $this->actingAs($this->admin())->getJson("/topology/customers/{$customer->id}/summary")
            ->assertOk()
            ->assertJsonPath('online', true)
            ->assertJsonPath('whatsapp', '081234567890')
            ->assertJsonPath('ont.serial_number', 'ZTEG123')
            ->assertJsonPath('billing', ['outstanding' => 250000, 'count' => 2, 'oldest_due_date' => '2026-11-10'])
            ->assertJsonMissingPath('pppoe_password');
    }

    public function test_customer_popup_hides_bills_from_technician_and_online_state_when_router_is_down(): void
    {
        $customer = Customer::factory()->create(['pppoe_online' => true]);
        $customer->router->update(['status' => RouterStatus::Offline]);

        $this->actingAs($this->userWithRole('Teknisi'))->getJson("/topology/customers/{$customer->id}/summary")
            ->assertOk()
            ->assertJsonPath('billing', null)
            ->assertJsonPath('online', null);
    }

    public function test_moves_customer_location_from_the_map(): void
    {
        $customer = Customer::factory()->create(['latitude' => -7.25, 'longitude' => 112.75]);

        $this->actingAs($this->admin())->put("/topology/customers/{$customer->id}/location", ['latitude' => -7.2512345, 'longitude' => 112.7612345])->assertRedirect();

        $customer->refresh();
        $this->assertEquals(-7.2512345, (float) $customer->latitude);
        $this->assertEquals(112.7612345, (float) $customer->longitude);
    }

    public function test_rejects_out_of_range_customer_location(): void
    {
        $customer = Customer::factory()->create(['latitude' => -7.25, 'longitude' => 112.75]);

        $this->actingAs($this->admin())->put("/topology/customers/{$customer->id}/location", ['latitude' => 120, 'longitude' => 112.7])->assertSessionHasErrors('latitude');
    }

    public function test_technician_cannot_move_customer_location(): void
    {
        $customer = Customer::factory()->create(['latitude' => -7.25, 'longitude' => 112.75]);

        $this->actingAs($this->userWithRole('Teknisi'))->put("/topology/customers/{$customer->id}/location", ['latitude' => -7.3, 'longitude' => 112.8])->assertForbidden();
    }

    public function test_placing_customer_can_also_assign_odp_and_clears_old_port(): void
    {
        $oldOdp = Odp::factory()->create();
        $newOdp = Odp::factory()->create(['router_id' => $oldOdp->router_id]);
        $customer = Customer::factory()->create(['router_id' => $oldOdp->router_id, 'odp_id' => $oldOdp->id, 'odp_port' => 3]);

        $this->actingAs($this->admin())->put("/topology/customers/{$customer->id}/location", ['latitude' => -7.3, 'longitude' => 112.8, 'odp_id' => $newOdp->id])->assertRedirect();

        $customer->refresh();
        $this->assertSame($newOdp->id, $customer->odp_id);
        $this->assertNull($customer->odp_port);
    }

    public function test_keeps_port_when_odp_is_unchanged(): void
    {
        $odp = Odp::factory()->create();
        $customer = Customer::factory()->create(['router_id' => $odp->router_id, 'odp_id' => $odp->id, 'odp_port' => 3]);

        $this->actingAs($this->admin())->put("/topology/customers/{$customer->id}/location", ['latitude' => -7.3, 'longitude' => 112.8, 'odp_id' => $odp->id])->assertRedirect();

        $this->assertSame(3, $customer->fresh()->odp_port);
    }

    public function test_rejects_odp_from_another_router(): void
    {
        $customer = Customer::factory()->create();
        $foreignOdp = Odp::factory()->create();

        $this->actingAs($this->admin())->put("/topology/customers/{$customer->id}/location", ['latitude' => -7.3, 'longitude' => 112.8, 'odp_id' => $foreignOdp->id])->assertSessionHasErrors('odp_id');
    }

    public function test_moves_odp_location_from_the_map(): void
    {
        $odp = Odp::factory()->create(['latitude' => -7.25, 'longitude' => 112.75]);

        $this->actingAs($this->admin())->put("/topology/odps/{$odp->id}/location", ['latitude' => -7.2612345, 'longitude' => 112.7712345])->assertRedirect();

        $odp->refresh();
        $this->assertEquals(-7.2612345, (float) $odp->latitude);
        $this->assertEquals(112.7712345, (float) $odp->longitude);
    }

    public function test_technician_cannot_move_odp_location(): void
    {
        $odp = Odp::factory()->create(['latitude' => -7.25, 'longitude' => 112.75]);

        $this->actingAs($this->userWithRole('Teknisi'))->put("/topology/odps/{$odp->id}/location", ['latitude' => -7.3, 'longitude' => 112.8])->assertForbidden();
    }
}
