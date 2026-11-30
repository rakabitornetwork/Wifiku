<?php

namespace Tests\Feature\Mitra;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Queue;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class MitraAccountTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    public function test_account_page_is_reachable_even_when_access_has_lapsed(): void
    {
        $mitra = $this->mitra(100000, '-5 days');

        $this->actingAs($mitra)->get('/mitra/akun')->assertOk()->assertInertia(fn (Assert $page) => $page
            ->component('Mitra/Account')
            ->where('account.name', $mitra->name)
            ->where('account.email', $mitra->email));
    }

    public function test_mitra_changes_own_password(): void
    {
        Queue::fake();
        $mitra = $this->mitra();

        $this->actingAs($mitra)->put('/mitra/akun/password', [
            'current_password' => 'password',
            'password' => 'sandi-baru-123',
            'password_confirmation' => 'sandi-baru-123',
        ])->assertSessionHasNoErrors()->assertRedirect();

        $this->assertTrue(Hash::check('sandi-baru-123', $mitra->refresh()->password));
    }

    public function test_wrong_current_password_is_rejected(): void
    {
        $mitra = $this->mitra();

        $this->actingAs($mitra)->put('/mitra/akun/password', [
            'current_password' => 'salah-sekali',
            'password' => 'sandi-baru-123',
            'password_confirmation' => 'sandi-baru-123',
        ])->assertSessionHasErrors('current_password');

        $this->assertTrue(Hash::check('password', $mitra->refresh()->password));
    }
}
