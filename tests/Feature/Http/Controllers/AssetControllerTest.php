<?php

namespace Tests\Feature\Http\Controllers;

use App\Enums\AssetStatus;
use App\Models\Asset;
use App\Models\Customer;
use App\Models\Router;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class AssetControllerTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    /**
     * @return array<string, mixed>
     */
    private function validPayload(array $overrides = []): array
    {
        return [
            'type' => 'ont',
            'brand' => 'ZTE',
            'model' => 'F609',
            'serial_number' => 'zteg12345678',
            'mac_address' => 'aa-bb-cc-dd-ee-ff',
            'ownership' => 'company',
            'status' => 'in_stock',
            ...$overrides,
        ];
    }

    public function test_lists_assets_with_customer_and_filters_by_status(): void
    {
        Asset::factory()->create(['status' => AssetStatus::InStock]);
        Asset::factory()->for(Customer::factory())->create(['status' => AssetStatus::Installed]);

        $this->actingAs($this->admin())->get('/assets?status=installed')->assertInertia(
            fn (Assert $page) => $page->component('Assets/Index')->has('assets.data', 1)->has('assets.data.0.customer'),
        );
    }

    public function test_normalizes_serial_and_mac_address_on_create(): void
    {
        $this->actingAs($this->admin())->post('/assets', $this->validPayload())->assertSessionDoesntHaveErrors();

        $this->assertDatabaseHas('assets', ['serial_number' => 'ZTEG12345678', 'mac_address' => 'AA:BB:CC:DD:EE:FF']);
    }

    public function test_rejects_duplicate_serial_number_and_invalid_mac(): void
    {
        Asset::factory()->create(['serial_number' => 'ZTEG12345678']);

        $this->actingAs($this->admin())->post('/assets', $this->validPayload(['mac_address' => 'bukan-mac']))
            ->assertSessionHasErrors(['serial_number', 'mac_address']);
    }

    public function test_installed_asset_requires_a_customer(): void
    {
        $this->actingAs($this->admin())->post('/assets', $this->validPayload(['status' => 'installed']))->assertSessionHasErrors('customer_id');
    }

    public function test_asset_in_stock_never_keeps_a_customer(): void
    {
        $customer = Customer::factory()->create();

        $this->actingAs($this->admin())->post('/assets', $this->validPayload(['customer_id' => $customer->id]))->assertSessionHasNoErrors();

        $this->assertNull(Asset::firstOrFail()->customer_id);
    }

    public function test_assigns_asset_to_customer_when_installed(): void
    {
        $customer = Customer::factory()->create();

        $this->actingAs($this->admin())->post('/assets', $this->validPayload(['status' => 'installed', 'customer_id' => $customer->id]))->assertSessionDoesntHaveErrors();

        $this->assertSame($customer->id, Asset::sole()->customer_id);
    }

    public function test_updates_asset_keeping_its_own_serial_number(): void
    {
        $asset = Asset::factory()->create(['serial_number' => 'ZTEG12345678', 'mac_address' => 'AA:BB:CC:DD:EE:FF']);

        $this->actingAs($this->admin())->put("/assets/{$asset->id}", $this->validPayload(['status' => 'broken', 'notes' => 'Port LAN mati']))
            ->assertSessionDoesntHaveErrors();

        $this->assertSame(AssetStatus::Broken, $asset->fresh()->status);
    }

    public function test_deletes_asset(): void
    {
        $asset = Asset::factory()->create();

        $this->actingAs($this->admin())->delete("/assets/{$asset->id}");

        $this->assertModelMissing($asset);
    }

    public function test_bulk_status_only_changes_assets_with_pppoe_and_randomizes_install_date(): void
    {
        $customer = Customer::factory()->create();
        $withPppoe = Asset::factory()->for($customer)->count(3)->create(['pppoe_username' => 'user@isp', 'status' => AssetStatus::InStock, 'installed_at' => null]);
        $withoutPppoe = Asset::factory()->for($customer)->create(['pppoe_username' => null, 'status' => AssetStatus::InStock]);

        $this->actingAs($this->admin())->post('/assets/bulk-status', [
            'ids' => [...$withPppoe->pluck('id'), $withoutPppoe->id],
            'status' => 'installed',
            'randomize_installed_at' => true,
        ])->assertRedirect();

        foreach ($withPppoe->fresh() as $asset) {
            $this->assertSame(AssetStatus::Installed, $asset->status);
            $this->assertTrue($asset->installed_at->between(now()->subYears(2)->startOfDay(), now()->endOfDay()));
        }

        $this->assertSame(AssetStatus::InStock, $withoutPppoe->fresh()->status);
    }

    public function test_bulk_installed_skips_assets_without_customer_and_in_stock_releases_customer(): void
    {
        $orphan = Asset::factory()->create(['pppoe_username' => 'a@isp', 'status' => AssetStatus::InStock]);
        $owned = Asset::factory()->for(Customer::factory())->create(['pppoe_username' => 'b@isp', 'status' => AssetStatus::Installed, 'installed_at' => '2026-01-01']);
        $admin = $this->admin();

        $this->actingAs($admin)->post('/assets/bulk-status', ['ids' => [$orphan->id], 'status' => 'installed'])->assertRedirect();
        $this->assertSame(AssetStatus::InStock, $orphan->fresh()->status);

        $this->actingAs($admin)->post('/assets/bulk-status', ['ids' => [$owned->id], 'status' => 'in_stock'])->assertRedirect();
        $this->assertNull($owned->fresh()->customer_id);
        $this->assertSame('2026-01-01', $owned->fresh()->installed_at->toDateString());
    }

    public function test_bulk_status_select_all_follows_filters(): void
    {
        $match = Asset::factory()->for(Customer::factory())->create(['pppoe_username' => 'x@isp', 'status' => AssetStatus::Broken]);
        $other = Asset::factory()->for(Customer::factory())->create(['pppoe_username' => 'y@isp', 'status' => AssetStatus::InStock]);

        $this->actingAs($this->admin())->post('/assets/bulk-status', ['select_all' => true, 'filter_status' => 'broken', 'status' => 'installed'])->assertRedirect();

        $this->assertSame(AssetStatus::Installed, $match->fresh()->status);
        $this->assertSame(AssetStatus::InStock, $other->fresh()->status);
    }

    public function test_match_customers_pairs_by_pppoe_username_and_skips_duplicates(): void
    {
        $router = Router::factory()->create();
        $otherRouter = Router::factory()->create();
        $budi = Customer::factory()->create(['router_id' => $router->id, 'pppoe_username' => 'Budi@isp']);
        Customer::factory()->create(['router_id' => $router->id, 'pppoe_username' => 'sari@isp']);
        Customer::factory()->create(['router_id' => $otherRouter->id, 'pppoe_username' => 'sari@isp']);

        $matching = Asset::factory()->create(['pppoe_username' => 'budi@ISP', 'status' => AssetStatus::InStock]);
        $duplicate = Asset::factory()->create(['pppoe_username' => 'sari@isp', 'status' => AssetStatus::InStock]);
        $unknown = Asset::factory()->create(['pppoe_username' => 'zzz@isp', 'status' => AssetStatus::InStock]);
        $noPppoe = Asset::factory()->create(['pppoe_username' => null, 'status' => AssetStatus::InStock]);
        $alreadyOwned = Asset::factory()->for(Customer::factory())->create(['pppoe_username' => 'budi@isp', 'status' => AssetStatus::Installed]);
        $ownedBefore = $alreadyOwned->customer_id;

        $this->actingAs($this->admin())->post('/assets/match-customers')->assertRedirect();

        $this->assertSame($budi->id, $matching->fresh()->customer_id);
        $this->assertSame(AssetStatus::Installed, $matching->fresh()->status);
        $this->assertNull($duplicate->fresh()->customer_id);
        $this->assertNull($unknown->fresh()->customer_id);
        $this->assertNull($noPppoe->fresh()->customer_id);
        $this->assertSame($ownedBefore, $alreadyOwned->fresh()->customer_id);
    }

    public function test_changing_status_to_in_stock_releases_the_customer(): void
    {
        $asset = Asset::factory()->for(Customer::factory())->create(['status' => AssetStatus::Installed]);

        $this->actingAs($this->admin())->put("/assets/{$asset->id}", $this->validPayload([
            'serial_number' => $asset->serial_number,
            'mac_address' => $asset->mac_address,
            'status' => 'in_stock',
            'customer_id' => $asset->customer_id,
        ]))->assertSessionHasNoErrors();

        $this->assertSame(AssetStatus::InStock, $asset->fresh()->status);
        $this->assertNull($asset->fresh()->customer_id);
    }
}
