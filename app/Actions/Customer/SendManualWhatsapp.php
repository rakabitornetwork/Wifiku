<?php

namespace App\Actions\Customer;

use App\Enums\InvoiceStatus;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\User;
use App\Models\WhatsappMessage;
use App\Services\Whatsapp\CustomerNotifier;
use App\Services\Whatsapp\EvolutionApiClient;
use Illuminate\Validation\ValidationException;

/**
 * Mengirim satu pesan WhatsApp ke pelanggan atas permintaan admin: tagihan, pengingat, pemberitahuan isolir,
 * layanan aktif kembali, atau teks bebas. Ditolak dengan pesan jelas bila gateway WhatsApp tidak aktif, supaya tidak
 * ada pesan yang hanya tercatat gagal.
 */
class SendManualWhatsapp
{
    public function __construct(
        private readonly CustomerNotifier $notifier,
        private readonly EvolutionApiClient $client,
    ) {}

    /**
     * @throws ValidationException
     */
    public function handle(Customer $customer, string $kind, ?int $invoiceId, ?string $text, User $actor): WhatsappMessage
    {
        if (! $this->client->isConfigured()) {
            throw ValidationException::withMessages(['kind' => 'WhatsApp belum aktif atau belum dikonfigurasi di Pengaturan.']);
        }

        if (blank($customer->whatsapp)) {
            throw ValidationException::withMessages(['kind' => "{$customer->name} belum punya nomor WhatsApp."]);
        }

        if ($kind === 'custom') {
            $message = $this->notifier->manualText($customer, (string) $text);
        } else {
            $invoice = in_array($kind, ['invoice', 'reminder'], true) ? $this->outstandingInvoice($customer, $invoiceId) : null;
            $message = $this->notifier->manual($customer, $kind, $invoice);
        }

        activity('Pesan')->causedBy($actor)->withProperties(['pelanggan' => $customer->customer_code, 'jenis' => $kind])
            ->log("Kirim WhatsApp manual ({$kind}) ke {$customer->name} ({$customer->customer_code})");

        return $message;
    }

    /**
     * @throws ValidationException
     */
    private function outstandingInvoice(Customer $customer, ?int $invoiceId): Invoice
    {
        $invoice = $invoiceId === null ? null : $customer->invoices()->whereKey($invoiceId)->whereIn('status', [InvoiceStatus::Unpaid, InvoiceStatus::Partial])->first();

        if ($invoice === null) {
            throw ValidationException::withMessages(['invoice_id' => 'Pilih invoice pelanggan yang belum lunas.']);
        }

        return $invoice;
    }
}
