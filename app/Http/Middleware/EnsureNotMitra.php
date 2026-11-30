<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Menutup seluruh panel admin bagi akun Mitra; Mitra hanya boleh memakai area /mitra.
 */
class EnsureNotMitra
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (! $user instanceof User || ! $user->isMitra()) {
            return $next($request);
        }

        if ($request->expectsJson()) {
            abort(403, 'Akun mitra tidak dapat mengakses panel admin.');
        }

        return redirect()->route('mitra.customers');
    }
}
