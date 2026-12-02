<?php

namespace App\Actions\Vpn;

use App\Enums\InvoiceStatus;
use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Enums\VpnAccountStatus;
use App\Jobs\Vpn\RemoveVpnAccountJob;
use App\Models\Invoice;
use App\Models\Payment;
use App\Models\VpnAccount;
use Illuminate\Support\Facades\DB;

/**
 * Menghapus akun VPN beserta PPP secret dan port forward-nya di router server (lewat antrean).
 * Riwayat tagihan dipertahankan; tagihan yang belum dibayar dibatalkan.
 */
class DeleteVpnAccount
{
    /**
     * @return string|null pesan alasan akun tidak boleh dihapus sekarang, atau null bila akun sudah dihapus
     */
    public function handle(VpnAccount $account): ?string
    {
        $invoices = $account->invoices()->withTrashed()->get();

        // Transaksi online yang masih berlaku bisa dibayar pelanggan kapan saja; menghapus akun sekarang akan membuat
        // uang masuk ke tagihan yang sudah dibatalkan dan tanpa pemilik.
        $hasLivePayment = Payment::query()
            ->whereIn('invoice_id', $invoices->modelKeys())
            ->where('status', PaymentStatus::Pending)
            ->where('method', PaymentMethod::Gateway)
            ->where(fn ($query) => $query->whereNull('expires_at')->orWhere('expires_at', '>', now()))
            ->exists();

        if ($hasLivePayment) {
            return 'Akun VPN ini masih punya transaksi pembayaran online yang belum kedaluwarsa. Tunggu sampai kedaluwarsa atau sampai dibayar, lalu hapus.';
        }

        if ($invoices->isNotEmpty()) {
            if ($account->status !== VpnAccountStatus::Disabled) {
                return 'Akun VPN ini punya riwayat tagihan. Ubah statusnya menjadi Nonaktif lebih dulu, lalu hapus.';
            }

            if ($invoices->contains(fn (Invoice $invoice): bool => $invoice->status === InvoiceStatus::Partial)) {
                return 'Akun VPN ini masih punya tagihan yang dibayar sebagian. Selesaikan atau batalkan tagihan itu lebih dulu.';
            }

            // Riwayat tagihan dipertahankan (relasi ke akun dilepas oleh database); identitas akun dicatat di catatan tagihan.
            DB::transaction(function () use ($account, $invoices): void {
                $label = "Akun VPN dihapus: {$account->name} ({$account->username})";

                foreach ($invoices as $invoice) {
                    $invoice->notes = trim(($invoice->notes ? $invoice->notes."\n" : '').$label);

                    if ($invoice->status === InvoiceStatus::Unpaid) {
                        $invoice->status = InvoiceStatus::Cancelled;
                    }

                    $invoice->saveQuietly();
                }
            });
        }

        $account->loadMissing('server:id,router_id');
        $account->delete();

        RemoveVpnAccountJob::dispatch($account->vpn_server_id, $account->server->router_id, $account->username);

        return null;
    }
}
