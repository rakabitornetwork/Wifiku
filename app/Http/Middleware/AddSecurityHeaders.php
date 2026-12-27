<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Vite;
use Symfony\Component\HttpFoundation\Response;

/**
 * Header keamanan untuk semua respons aplikasi, termasuk halaman 404.
 *
 * CSP masih report-only: pelanggaran hanya tercatat di konsol browser dan tidak ada yang diblokir. Sebelum diganti menjadi
 * Content-Security-Policy, skrip inline di pratinjau Generator Halaman Isolir (iframe srcDoc mewarisi CSP) harus ditangani dulu.
 */
class AddSecurityHeaders
{
    public function handle(Request $request, Closure $next): Response
    {
        $nonce = Vite::useCspNonce();

        $response = $next($request);

        $response->headers->set('X-Frame-Options', 'SAMEORIGIN');
        // Origin tetap dikirim ke situs luar karena server ubin OpenStreetMap mewajibkan Referer.
        $response->headers->set('Referrer-Policy', 'strict-origin-when-cross-origin');

        // Server dev Vite memuat aset dari port lain, jadi CSP hanya berlaku untuk aset hasil build.
        if (! Vite::isRunningHot()) {
            $response->headers->set('Content-Security-Policy-Report-Only', $this->contentSecurityPolicy($nonce));
        }

        return $response;
    }

    private function contentSecurityPolicy(string $nonce): string
    {
        return implode('; ', [
            "default-src 'self'",
            "script-src 'self' 'nonce-{$nonce}'",
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data: blob: https://*.tile.openstreetmap.org https://server.arcgisonline.com",
            "font-src 'self' data:",
            "connect-src 'self' https://nominatim.openstreetmap.org",
            "object-src 'none'",
            "base-uri 'self'",
            "form-action 'self'",
            "frame-ancestors 'self'",
        ]);
    }
}
