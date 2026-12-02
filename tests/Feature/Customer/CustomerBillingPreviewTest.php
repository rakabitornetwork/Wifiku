<?php

namespace Tests\Feature\Customer;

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
}
