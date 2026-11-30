<?php

namespace App\Actions\Invoice;

use App\Enums\CustomerStatus;
use App\Enums\InvoiceStatus;
use App\Jobs\Network\ReopenCustomerJob;
use App\Models\Invoice;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Menghapus permanen invoice pelanggan yang belum pernah dibayar (belum dibayar atau sudah dibatalkan), mis. karena
 * salah terbit. Invoice yang dibatalkan tetap memesan periodenya sehingga periode itu terlewat dari penagihan
 * berikutnya; menghapusnya membebaskan periode tersebut. Invoice yang sudah ada pembayarannya dan invoice VPN ditolak.
 */
class DeleteInvoice
{
    /**
     * @return bool true bila pelanggan yang terisolir dibuka kembali karena tunggakannya hilang.
     *
     * @throws ValidationException
     */
    public function handle(Invoice $invoice, User $actor): bool
    {
        $invoice->loadMissing('customer');

        if ($invoice->vpn_account_id !== null || $invoice->customer === null) {
            throw ValidationException::withMessages(['invoice' => 'Hanya invoice pelanggan PPPoE yang dapat dihapus di sini.']);
        }

        if (! in_array($invoice->status, [InvoiceStatus::Unpaid, InvoiceStatus::Cancelled], true) || $invoice->amount_paid > 0 || $invoice->payments()->exists()) {
            throw ValidationException::withMessages(['invoice' => 'Invoice yang sudah ada pembayarannya tidak dapat dihapus.']);
        }

        $customer = $invoice->customer;
        $number = $invoice->invoice_number;
        $period = $invoice->period_start->toDateString().' s.d. '.$invoice->period_end->toDateString();

        DB::transaction(function () use ($invoice): void {
            $invoice->items()->delete();
            $invoice->forceDelete();
        });

        activity('Invoice')->causedBy($actor)->withProperties([
            'invoice' => $number,
            'pelanggan' => $customer->customer_code,
            'periode' => $period,
        ])->log("Hapus permanen invoice {$number} ({$customer->customer_code})");

        $reopening = $customer->status === CustomerStatus::Isolated;

        if ($reopening) {
            // Job memeriksa ulang: pelanggan tetap terisolir bila masih ada invoice lain yang menunggak.
            ReopenCustomerJob::dispatch($customer);
        }

        return $reopening;
    }
}
