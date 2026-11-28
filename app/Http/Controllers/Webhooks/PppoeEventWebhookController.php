<?php

namespace App\Http\Controllers\Webhooks;

use App\Http\Controllers\Controller;
use App\Jobs\Network\SyncPppoeSessionsJob;
use App\Models\Customer;
use App\Models\Router;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PppoeEventWebhookController extends Controller
{
    /**
     * Dipanggil script on-up / on-down PPP Profile MikroTik saat sesi PPPoE tersambung atau putus.
     * Isi webhook hanya dipakai sebagai pemicu: keadaan sebenarnya dibaca ulang dari /ppp/active router, sehingga
     * status yang tersimpan tidak bergantung pada data kiriman dan notifikasi tetap diringkas bila banyak sekaligus.
     */
    public function __invoke(Request $request, Router $router): JsonResponse
    {
        $token = (string) $request->input('token');

        if (blank($router->webhook_token) || ! hash_equals($router->webhook_token, $token)) {
            return response()->json(['success' => false, 'message' => 'Invalid token'], 403);
        }

        if (! in_array($request->input('event'), ['up', 'down'], true)) {
            return response()->json(['success' => false, 'message' => 'Invalid event'], 422);
        }

        $isCustomer = Customer::query()
            ->where('router_id', $router->id)
            ->where('pppoe_username', (string) $request->input('user'))
            ->exists();

        if (! $isCustomer) {
            return response()->json(['success' => true, 'message' => 'Not a customer session']);
        }

        SyncPppoeSessionsJob::dispatch($router)->delay(now()->addSeconds(2));

        return response()->json(['success' => true]);
    }
}
