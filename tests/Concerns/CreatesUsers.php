<?php

namespace Tests\Concerns;

use App\Models\User;
use App\Support\Permissions;
use Carbon\CarbonImmutable;
use Database\Seeders\RoleSeeder;

trait CreatesUsers
{
    protected function userWithRole(string $role): User
    {
        $this->seed(RoleSeeder::class);

        return User::factory()->create()->assignRole($role);
    }

    protected function owner(): User
    {
        return $this->userWithRole('Owner');
    }

    protected function admin(): User
    {
        return $this->userWithRole('Admin');
    }

    /**
     * Mitra penagih; $accessUntil berupa teks tanggal relatif/absolut, null berarti belum pernah bayar akses.
     */
    protected function mitra(int $fee = 100000, ?string $accessUntil = '+10 days'): User
    {
        static $sequence = 0;
        $sequence++;

        $mitra = $this->userWithRole(Permissions::MITRA_ROLE);
        $mitra->forceFill([
            'phone' => '62812'.str_pad((string) $sequence, 8, '0', STR_PAD_LEFT),
            'mitra_monthly_fee' => $fee,
            'mitra_access_until' => $accessUntil === null ? null : CarbonImmutable::parse($accessUntil)->toDateString(),
        ])->save();

        return $mitra->refresh();
    }
}
