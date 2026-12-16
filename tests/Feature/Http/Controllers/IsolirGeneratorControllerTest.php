<?php

namespace Tests\Feature\Http\Controllers;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

class IsolirGeneratorControllerTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    public function test_owner_sees_generator_with_defaults_from_settings(): void
    {
        $this->actingAs($this->owner())->get('/settings/isolir-generator')->assertInertia(
            fn (Assert $page) => $page
                ->component('IsolirGenerator/Index')
                ->where('defaults.hostDomain', 'isolir.teslatech.my.id')
                ->has('defaults.company')
                ->has('defaults.title')
                ->where('defaults.payBaseUrl', fn (string $url): bool => str_ends_with($url, '/isolir')),
        );
    }

    public function test_guest_is_redirected_to_login(): void
    {
        $this->get('/settings/isolir-generator')->assertRedirect('/login');
    }
}
