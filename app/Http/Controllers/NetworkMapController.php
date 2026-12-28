<?php

namespace App\Http\Controllers;

use App\Support\NetworkMap;
use Illuminate\Support\Collection;
use Inertia\Inertia;
use Inertia\Response;

class NetworkMapController extends Controller
{
    /**
     * Denah jaringan 3D; rincian pelanggan baru diambil saat rumahnya diklik.
     */
    public function __invoke(NetworkMap $networkMap): Response
    {
        return Inertia::render('Topology/Network', [
            'routers' => fn (): Collection => $networkMap->routers(),
            'odps' => fn (): Collection => $networkMap->odps(withNames: true),
            'customers' => fn (): Collection => $networkMap->customers(withIdentity: true),
        ]);
    }
}
