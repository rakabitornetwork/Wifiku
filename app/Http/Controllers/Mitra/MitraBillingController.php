<?php

namespace App\Http\Controllers\Mitra;

use App\Actions\Payment\CreateOnlinePayment;
use App\Drivers\Payment\Exceptions\PaymentGatewayException;
use App\Http\Controllers\Controller;
use App\Models\Invoice;
use App\Services\Vpn\VpnBillingPresenter;
use App\Support\Toast;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Inertia\Inertia;
use Inertia\Response;
use Symfony\Component\HttpFoundation\Response as SymfonyResponse;

class MitraBillingController extends Controller
{
    /**
     * Tagihan biaya akses bulanan mitra; tetap bisa dibuka saat akses terkunci agar mitra dapat membayar.
     */
    public function index(Request $request, VpnBillingPresenter $presenter): Response
    {
        $mitra = $request->user();

        $invoices = $mitra->mitraInvoices()
            ->with(['payments' => fn ($query) => $query->latest('id')])
            ->latest('period_start')
            ->latest('id')
            ->paginate(12)
            ->through(function (Invoice $invoice) use ($presenter): array {
                $row = $presenter->row($invoice);

                return ['id' => $invoice->id, ...$row];
            });

        return Inertia::render('Mitra/Billing', [
            'access_until' => $mitra->mitra_access_until?->toDateString(),
            'monthly_fee' => (int) $mitra->mitra_monthly_fee,
            'is_active_access' => $mitra->hasActiveMitraAccess(),
            'invoices' => $invoices,
            'payment' => $presenter->paymentOptions(),
        ]);
    }

    /**
     * Membuat transaksi gateway untuk invoice akses milik mitra yang sedang login, lalu mengalihkan ke halaman bayar.
     */
    public function pay(Request $request, Invoice $invoice, CreateOnlinePayment $createOnlinePayment): SymfonyResponse|RedirectResponse
    {
        abort_if($invoice->mitra_id !== $request->user()->id, 404);

        $validated = $request->validate([
            'channel' => ['required', 'string', 'max:50'],
        ]);

        try {
            $payment = $createOnlinePayment->handle($invoice, $validated['channel']);
        } catch (PaymentGatewayException $exception) {
            Log::warning('Gagal membuat transaksi biaya akses mitra.', ['invoice_id' => $invoice->id, 'error' => $exception->getMessage()]);
            Toast::error('Pembayaran online sedang tidak dapat diproses. Silakan coba lagi atau hubungi admin.');

            return back();
        }

        if (blank($payment->checkout_url)) {
            Toast::error('Gateway tidak mengembalikan halaman pembayaran. Silakan hubungi admin.');

            return back();
        }

        return Inertia::location($payment->checkout_url);
    }
}
