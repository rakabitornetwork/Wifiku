<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Menutup seluruh panel admin bagi akun Mitra dan Monitor, termasuk halaman tanpa permission seperti Dashboard dan Profil.
 * Mitra hanya boleh memakai area /mitra, Monitor hanya /monitor.
 */
class EnsureNotMitra
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user instanceof User && $user->isMonitor()) {
            abort_if($request->expectsJson(), 403, 'Akun monitor hanya dapat membuka layar monitor.');

            return redirect()->route('monitor');
        }

        if (! $user instanceof User || ! $user->isMitra()) {
            return $next($request);
        }

        if ($request->expectsJson()) {
            abort(403, 'Akun mitra tidak dapat mengakses panel admin.');
        }

        return redirect()->route('mitra.customers');
    }
}
