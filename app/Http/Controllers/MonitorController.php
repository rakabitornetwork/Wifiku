<?php

namespace App\Http\Controllers;

use App\Models\Router;
use App\Support\NetworkAlerts;
use App\Support\NetworkMap;
use Carbon\CarbonImmutable;
use Inertia\Inertia;
use Inertia\Response;

class MonitorController extends Controller
{
    /**
     * Layar monitor kantor: bisa dilihat tamu, jadi tidak membawa identitas pelanggan.
     */
    public function __invoke(NetworkMap $networkMap, NetworkAlerts $networkAlerts): Response
    {
        $lastRouterCheck = Router::max('last_checked_at');

        return Inertia::render('Topology/Monitor', [
            'routers' => $networkMap->routers(),
            'odps' => $networkMap->odps(withNames: false),
            'customers' => $networkMap->customers(withIdentity: false),
            'alerts' => $networkAlerts->current(),
            'generated_at' => now()->utc()->toIso8601String(),
            'last_router_check_at' => $lastRouterCheck === null ? null : CarbonImmutable::parse($lastRouterCheck)->utc()->toIso8601String(),
        ]);
    }
}
