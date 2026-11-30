<?php

namespace Tests\Feature\Mitra;

use App\Models\Customer;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class MitraModelTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    public function test_mitra_with_zero_fee_always_has_access(): void
    {
        $mitra = $this->mitra(0, null);

        $this->assertNull($mitra->mitra_access_until);
        $this->assertTrue($mitra->hasActiveMitraAccess());
    }

    public function test_access_is_inclusive_of_last_day(): void
    {
        $today = CarbonImmutable::today();
        $mitra = $this->mitra(100000, $today->toDateString());

        $this->assertTrue($mitra->hasActiveMitraAccess($today));
        $this->assertFalse($mitra->hasActiveMitraAccess($today->addDay()));
    }

    public function test_paid_mitra_without_access_date_is_locked(): void
    {
        $mitra = $this->mitra(100000, null);

        $this->assertFalse($mitra->hasActiveMitraAccess());
    }

    public function test_owned_by_scope_returns_only_that_mitras_customers(): void
    {
        $mitraA = $this->mitra();
        $mitraB = $this->mitra();

        $ownedByA = Customer::factory()->create(['mitra_id' => $mitraA->id]);
        Customer::factory()->create(['mitra_id' => $mitraB->id]);
        Customer::factory()->create();
        Customer::factory()->create();

        $ids = Customer::query()->ownedBy($mitraA)->pluck('id')->all();

        $this->assertSame([$ownedByA->id], $ids);
        $this->assertSame($mitraA->id, $ownedByA->mitra->id);
        $this->assertCount(1, $mitraA->mitraCustomers);
    }

    public function test_mitra_role_has_no_admin_permissions(): void
    {
        $mitra = $this->mitra();

        $this->assertCount(0, $mitra->getAllPermissions());
        $this->assertTrue($mitra->isMitra());
        $this->assertFalse($this->owner()->isMitra());
        $this->assertNotContains('Mitra', Permissions::all());
    }
}
