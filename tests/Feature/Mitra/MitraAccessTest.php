<?php

namespace Tests\Feature\Mitra;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class MitraAccessTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    public function test_mitra_is_redirected_away_from_admin_pages(): void
    {
        $this->actingAs($this->mitra());

        foreach (['/dashboard', '/customers', '/invoices', '/profil', '/reports/profit-loss'] as $path) {
            $this->get($path)->assertRedirect('/mitra');
        }
    }

    public function test_mitra_json_request_to_admin_route_is_forbidden(): void
    {
        $this->actingAs($this->mitra())
            ->getJson('/dashboard')
            ->assertForbidden();
    }

    public function test_mitra_can_still_log_out(): void
    {
        $this->actingAs($this->mitra())
            ->post('/logout')
            ->assertRedirect(route('login'));

        $this->assertGuest();
    }

    public function test_login_sends_mitra_to_mitra_area_even_with_intended_admin_url(): void
    {
        $mitra = $this->mitra();
        $mitra->forceFill(['password' => 'rahasia-123'])->save();

        $this->get('/customers')->assertRedirect(route('login'));

        $this->post('/login', ['email' => $mitra->email, 'password' => 'rahasia-123'])
            ->assertRedirect(route('mitra.customers'))
            ->assertSessionMissing('url.intended');
    }

    public function test_staff_cannot_open_mitra_area(): void
    {
        $this->actingAs($this->admin())->get('/mitra')->assertForbidden();
    }

    public function test_active_mitra_can_open_mitra_area(): void
    {
        $this->actingAs($this->mitra())->get('/mitra')->assertOk();
    }

    public function test_lapsed_mitra_is_sent_to_access_billing(): void
    {
        $this->actingAs($this->mitra(100000, '-1 day'));

        $this->get('/mitra')->assertRedirect('/mitra/tagihan-akses');
        $this->get('/mitra/tagihan-akses')->assertOk();
    }

    public function test_deactivated_mitra_session_is_logged_out(): void
    {
        $mitra = $this->mitra();
        $this->actingAs($mitra);
        $mitra->forceFill(['is_active' => false])->save();

        $this->get('/mitra')->assertRedirect('/login');
        $this->assertGuest();
    }
}
