<?php

namespace Tests\Feature\Console;

use App\Enums\AssetStatus;
use App\Models\Asset;
use App\Models\Customer;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class PairAssetsByPppoeTest extends TestCase
{
    use RefreshDatabase;

    public function test_dry_run_changes_nothing(): void
    {
        Customer::factory()->create(['pppoe_username' => 'budi@net']);
        $asset = Asset::factory()->create(['pppoe_username' => 'budi@net']);

        $this->artisan('assets:pair-pppoe')->assertSuccessful();

        $this->assertSame(AssetStatus::InStock, $asset->fresh()->status);
    }

    public function test_apply_installs_latest_seen_ont_and_applies_corrections(): void
    {
        $budi = Customer::factory()->create(['pppoe_username' => 'budi@net']);
        $dona = Customer::factory()->create(['pppoe_username' => 'donanugi@net']);
        $old = Asset::factory()->create(['pppoe_username' => 'budi@net', 'last_seen_at' => now()->subDays(10)]);
        $new = Asset::factory()->create(['pppoe_username' => 'budi@net', 'last_seen_at' => now()]);
        $fixed = Asset::factory()->create(['pppoe_username' => 'dona@net']);
        $orphan = Asset::factory()->create(['pppoe_username' => 'tidakada@net']);
        $offline = Asset::factory()->create(['pppoe_username' => null]);

        $this->artisan('assets:pair-pppoe', ['--apply' => true, '--installed-at' => '2022-01-01', '--map' => ['dona@net=donanugi@net']])->assertSuccessful();

        $this->assertSame(AssetStatus::Installed, $new->fresh()->status);
        $this->assertSame($budi->id, $new->fresh()->customer_id);
        $this->assertSame('2022-01-01', $new->fresh()->installed_at->toDateString());
        $this->assertSame(AssetStatus::InStock, $old->fresh()->status);
        $this->assertSame($dona->id, $fixed->fresh()->customer_id);
        $this->assertSame('donanugi@net', $fixed->fresh()->pppoe_username);
        $this->assertSame(AssetStatus::InStock, $orphan->fresh()->status);
        $this->assertSame(AssetStatus::InStock, $offline->fresh()->status);
    }

    public function test_customer_with_installed_ont_is_skipped(): void
    {
        $customer = Customer::factory()->create(['pppoe_username' => 'budi@net']);
        Asset::factory()->create(['status' => AssetStatus::Installed, 'customer_id' => $customer->id]);
        $stock = Asset::factory()->create(['pppoe_username' => 'budi@net']);

        $this->artisan('assets:pair-pppoe', ['--apply' => true])->assertSuccessful();

        $this->assertSame(AssetStatus::InStock, $stock->fresh()->status);
    }
}
