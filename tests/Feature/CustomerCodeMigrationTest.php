<?php

namespace Tests\Feature;

use App\Models\Customer;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class CustomerCodeMigrationTest extends TestCase
{
    use RefreshDatabase;

    private function migration(): object
    {
        return require base_path('database/migrations/2026_11_29_012101_convert_customer_codes_to_idp_format.php');
    }

    public function test_up_converts_old_codes_and_leaves_others_untouched(): void
    {
        $old = Customer::factory()->create(['customer_code' => 'TT-2611-0007']);
        $odd = Customer::factory()->create(['customer_code' => 'TT-X']);
        $new = Customer::factory()->create(['customer_code' => 'IDP26110001']);

        $this->migration()->up();

        $this->assertSame('IDP26110007', $old->fresh()->customer_code);
        $this->assertSame('TT-X', $odd->fresh()->customer_code);
        $this->assertSame('IDP26110001', $new->fresh()->customer_code);
    }

    public function test_down_restores_old_format(): void
    {
        $customer = Customer::factory()->create(['customer_code' => 'IDP26070012']);

        $this->migration()->down();

        $this->assertSame('TT-2607-0012', $customer->fresh()->customer_code);
    }
}
