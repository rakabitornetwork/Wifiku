<?php

namespace App\Http\Controllers\Webhooks;

use App\Actions\Router\RecordPppoeEvent;
use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\Router;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PppoeEventWebhookController extends Controller
{
    /**
     * Dipanggil script on-up / on-down PPP Profile MikroTik saat sesi PPPoE tersambung atau putus. Kejadian dicatat
     * langsung pada pelanggannya; pembacaan terjadwal tiap menit tetap berjalan sebagai pelengkap bila webhook hilang.
     */
    public function __invoke(Request $request, Router $router, RecordPppoeEvent $recordPppoeEvent): JsonResponse
    {
        $token = (string) $request->input('token');

        if (blank($router->webhook_token) || ! hash_equals($router->webhook_token, $token)) {
            return response()->json(['success' => false, 'message' => 'Invalid token'], 403);
        }

        if (! in_array($request->input('event'), ['up', 'down'], true)) {
            return response()->json(['success' => false, 'message' => 'Invalid event'], 422);
        }

        $customer = Customer::query()
            ->where('router_id', $router->id)
            ->where('pppoe_username', (string) $request->input('user'))
            ->first();

        if ($customer === null) {
            return response()->json(['success' => true, 'message' => 'Not a customer session']);
        }

        $recordPppoeEvent->handle($router, $customer, $request->input('event') === 'up', $this->address($request));

        return response()->json(['success' => true]);
    }

    /**
     * Alamat IP sesi dari parameter opsional `ip` (hanya dikirim script on-up); nilai yang bukan IP diabaikan.
     */
    private function address(Request $request): ?string
    {
        $ip = (string) $request->input('ip');

        return filter_var($ip, FILTER_VALIDATE_IP) ? $ip : null;
    }
}
