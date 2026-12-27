<?php

namespace Tests\Feature;

use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class SecurityHeadersTest extends TestCase
{
    use RefreshDatabase;

    public function test_pages_send_security_headers(): void
    {
        $this->assertSecurityHeaders($this->get('/login')->assertOk());
    }

    public function test_not_found_page_sends_security_headers(): void
    {
        $this->assertSecurityHeaders($this->get('/halaman-yang-tidak-ada')->assertNotFound());
    }

    public function test_inline_theme_script_carries_the_policy_nonce(): void
    {
        $response = $this->get('/login');

        $this->assertStringContainsString('<script nonce="'.$this->nonce($response).'">', (string) $response->getContent());
    }

    public function test_nonce_changes_on_every_request(): void
    {
        $this->assertNotSame($this->nonce($this->get('/login')), $this->nonce($this->get('/login')));
    }

    private function assertSecurityHeaders(TestResponse $response): void
    {
        $response->assertHeader('X-Frame-Options', 'SAMEORIGIN')
            ->assertHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
            ->assertHeaderMissing('Content-Security-Policy');

        $this->assertNotSame('', $this->nonce($response));
    }

    private function nonce(TestResponse $response): string
    {
        $policy = (string) $response->headers->get('Content-Security-Policy-Report-Only');

        $this->assertMatchesRegularExpression("/script-src 'self' 'nonce-[A-Za-z0-9]+'/", $policy);
        preg_match("/'nonce-([A-Za-z0-9]+)'/", $policy, $matches);

        return $matches[1];
    }
}
