<?php

namespace App\Http\Controllers;

use App\Enums\BillingCycle;
use App\Enums\BillingMode;
use App\Models\Customer;
use App\Models\Package;
use App\Services\Billing\BillingStartPreview;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Pratinjau penagihan untuk form pelanggan: kapan invoice pertama terbit dari Awal penagihan yang diisi.
 */
class CustomerBillingPreviewController extends Controller
{
    public function __invoke(Request $request, BillingStartPreview $preview): JsonResponse
    {
        $data = $request->validate([
            'installed_at' => ['required', 'date'],
            'billing_cycle' => ['required', Rule::enum(BillingCycle::class)],
            'billing_day' => ['nullable', 'integer', 'between:1,31'],
            'due_days' => ['nullable', 'integer', 'between:0,60'],
            'billing_mode' => ['nullable', Rule::enum(BillingMode::class)],
            'package_id' => ['nullable', 'integer', 'exists:packages,id'],
            'customer_id' => ['nullable', 'integer', 'exists:customers,id'],
        ]);

        $installedAt = CarbonImmutable::parse($data['installed_at']);
        $billingDay = $data['billing_cycle'] === BillingCycle::Anniversary->value ? $installedAt->day : (int) ($data['billing_day'] ?? 0);

        abort_if($billingDay < 1, 422, 'Tanggal tagihan belum diisi.');

        $customer = isset($data['customer_id']) ? Customer::query()->find($data['customer_id']) : null;

        // Harga diambil dari paket di server, bukan dari kiriman browser.
        $price = isset($data['package_id']) ? Package::query()->whereKey($data['package_id'])->value('price') : null;

        return response()->json($preview->handle($installedAt, $billingDay, (int) ($data['due_days'] ?? 0), $customer, null, $price === null ? null : (int) $price, BillingMode::tryFrom((string) ($data['billing_mode'] ?? ''))));
    }
}
