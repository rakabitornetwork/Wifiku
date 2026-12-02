<?php

namespace Tests\Feature\Customer;

use App\Models\Package;
use App\Models\User;
use App\Services\Settings\SettingService;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CustomerBillingPreviewTest extends TestCase
{
    use RefreshDatabase;

    private function owner(): User
    {
        $this->seed();

        return User::query()->where('email', 'amon@teslatech.my.id')->firstOrFail();
    }

    public function test_backdated_start_is_flagged_as_immediate_with_suggestion(): void
    {
        CarbonImmutable::setTestNow('2026-12-02 09:00:00');

        $this->actingAs($this->owner())
            ->getJson('/customers/billing-preview?'.http_build_query(['installed_at' => '2026-10-25', 'billing_cycle' => 'fixed', 'billing_day' => 25, 'due_days' => 0]))
            ->assertOk()
            ->assertJson(['immediate' => true, 'period_start' => '2026-10-25', 'period_end' => '2026-11-24', 'suggested_installed_at' => '2026-11-25']);
    }

    public function test_start_on_billing_day_waits_for_next_cycle(): void
    {
        $this->app->make(SettingService::class)->set('billing', 'issue_days_before', '3');
        CarbonImmutable::setTestNow('2026-12-02 09:00:00');

        $this->actingAs($this->owner())
            ->getJson('/customers/billing-preview?'.http_build_query(['installed_at' => '2026-11-25', 'billing_cycle' => 'fixed', 'billing_day' => 25, 'due_days' => 0]))
            ->assertOk()
            ->assertJson(['immediate' => false, 'issue_date' => '2026-12-22', 'period_start' => '2026-11-25', 'period_end' => '2026-12-24', 'due_date' => '2026-12-25', 'suggested_installed_at' => null]);
    }

    public function test_estimates_full_amount_when_package_is_given(): void
    {
        CarbonImmutable::setTestNow('2026-12-02 09:00:00');
        $package = Package::factory()->create(['price' => 150000]);

        $this->actingAs($this->owner())
            ->getJson('/customers/billing-preview?'.http_build_query(['installed_at' => '2026-11-25', 'billing_cycle' => 'fixed', 'billing_day' => 25, 'due_days' => 0, 'package_id' => $package->id]))
            ->assertOk()
            ->assertJson(['prorated' => false, 'monthly_price' => 150000, 'amount' => 150000, 'prorata_days' => null]);
    }

    public function test_estimates_prorata_amount_when_start_is_mid_cycle(): void
    {
        CarbonImmutable::setTestNow('2026-12-02 09:00:00');
        $package = Package::factory()->create(['price' => 150000]);

        // Siklus 25 Nov – 24 Des (30 hari); layanan mulai 5 Des = 20 hari.
        $this->actingAs($this->owner())
            ->getJson('/customers/billing-preview?'.http_build_query(['installed_at' => '2026-12-05', 'billing_cycle' => 'fixed', 'billing_day' => 25, 'due_days' => 0, 'package_id' => $package->id]))
            ->assertOk()
            ->assertJson(['prorated' => true, 'prorata_days' => 20, 'period_days' => 30, 'amount' => 100000]);
    }

    public function test_has_no_amount_without_package(): void
    {
        CarbonImmutable::setTestNow('2026-12-02 09:00:00');

        $this->actingAs($this->owner())
            ->getJson('/customers/billing-preview?'.http_build_query(['installed_at' => '2026-11-25', 'billing_cycle' => 'fixed', 'billing_day' => 25, 'due_days' => 0]))
            ->assertOk()
            ->assertJson(['amount' => null, 'monthly_price' => null]);
    }

    public function test_preview_follows_the_billing_mode_given(): void
    {
        CarbonImmutable::setTestNow('2026-12-02 09:00:00');
        $owner = $this->owner();
        $query = ['installed_at' => '2026-12-02', 'billing_cycle' => 'fixed', 'billing_day' => 25, 'due_days' => 0];

        // Bayar di muka: invoice 25 Nov – 24 Des terbit hari ini; bayar di akhir: terbit di akhir periode itu.
        $this->actingAs($owner)->getJson('/customers/billing-preview?'.http_build_query([...$query, 'billing_mode' => 'prepaid']))
            ->assertOk()->assertJson(['postpaid' => false, 'immediate' => true]);
        $this->actingAs($owner)->getJson('/customers/billing-preview?'.http_build_query([...$query, 'billing_mode' => 'postpaid']))
            ->assertOk()->assertJson(['postpaid' => true]);
        $this->actingAs($owner)->getJson('/customers/billing-preview?'.http_build_query([...$query, 'billing_mode' => 'salah']))->assertUnprocessable();
    }
}
