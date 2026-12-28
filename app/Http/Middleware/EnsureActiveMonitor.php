<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

/**
 * Layar monitor menyala berhari-hari, jadi akun yang dinonaktifkan harus keluar pada pembaruan berikutnya.
 */
class EnsureActiveMonitor
{
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->user()?->is_active !== false) {
            return $next($request);
        }

        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return redirect()->route('login');
    }
}
