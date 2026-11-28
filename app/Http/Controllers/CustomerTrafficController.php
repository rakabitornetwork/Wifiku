<?php

namespace App\Http\Controllers;

use App\Models\Customer;
use Illuminate\Http\JsonResponse;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Live trafik satu pelanggan PPPoE: memantau interface dinamis `<pppoe-USERNAME>` di router pelanggan itu.
 * Nama interface dibentuk di server dari username pelanggan, bukan diterima dari browser.
 */
class CustomerTrafficController extends RouterTrafficController
{
    public function customerSample(Customer $customer): JsonResponse
    {
        return $this->sampleFor($customer->router, $this->interfaceOf($customer));
    }

    public function customerStream(Customer $customer): JsonResponse|StreamedResponse
    {
        return $this->streamFor($customer->router, $this->interfaceOf($customer));
    }

    private function interfaceOf(Customer $customer): string
    {
        return "<pppoe-{$customer->pppoe_username}>";
    }
}
