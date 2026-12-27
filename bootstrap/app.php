<?php

use App\Http\Middleware\AddSecurityHeaders;
use App\Http\Middleware\EnsureCustomerPortalSession;
use App\Http\Middleware\EnsureMitra;
use App\Http\Middleware\EnsureMitraAccessActive;
use App\Http\Middleware\EnsureNotMitra;
use App\Http\Middleware\HandleInertiaRequests;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Spatie\Permission\Middleware\RoleMiddleware;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        // Global, bukan grup web, agar halaman 404 untuk URL tanpa rute juga mendapat header.
        $middleware->append(AddSecurityHeaders::class);

        $middleware->web(append: [
            HandleInertiaRequests::class,
        ]);

        // Callback gateway dan MikroTik tidak membawa token CSRF; keamanannya dari signature / token webhook.
        $middleware->validateCsrfTokens(except: ['webhooks/*']);

        // Pengunjung yang belum login diarahkan ke login yang sesuai: portal member VPN atau panel admin.
        $middleware->redirectGuestsTo(fn (Request $request) => $request->is('vpn-tunnel/*') ? route('portal.login', ['layanan' => 'vpn']) : route('login'));

        $middleware->alias([
            'role' => RoleMiddleware::class,
            'portal.customer' => EnsureCustomerPortalSession::class,
            'not-mitra' => EnsureNotMitra::class,
            'mitra' => EnsureMitra::class,
            'mitra.access' => EnsureMitraAccessActive::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $exceptions->render(function (NotFoundHttpException $exception, Request $request) {
            if ($request->is('api/*') || $request->expectsJson() && ! $request->hasHeader('X-Inertia')) {
                return null;
            }

            return Inertia::render('Errors/NotFound')->toResponse($request)->setStatusCode(404);
        });

        $exceptions->shouldRenderJsonWhen(
            fn (Request $request) => $request->is('api/*') || $request->expectsJson(),
        );
    })->create();
