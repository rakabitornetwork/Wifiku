<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Mitra yang masa aksesnya habis diarahkan ke halaman tagihan akses.
 */
class EnsureMitraAccessActive
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if (! $user instanceof User || ! $user->hasActiveMitraAccess()) {
            return redirect()->route('mitra.billing');
        }

        return $next($request);
    }
}
