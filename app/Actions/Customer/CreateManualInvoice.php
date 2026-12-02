<?php

namespace App\Actions\Customer;

use App\Enums\CustomerStatus;
use App\Jobs\Network\IsolateCustomerJob;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\User;
use App\Services\Billing\InvoiceGeneratorService;
use App\Services\Network\IsolationService;
use App\Services\Whatsapp\CustomerNotifier;
use Carbon\CarbonImmutable;
use Illuminate\Validation\ValidationException;

/**
 * Menerbitkan invoice manual untuk satu pelanggan dengan periode dan jatuh tempo pilihan admin.
 * Jatuh tempo yang sudah lewat langsung memicu isolir (dan WhatsApp isolir) lewat jalur isolir biasa; jatuh tempo
 * yang belum lewat mengirim pesan tagihan seperti invoice terjadwal.
 */
class CreateManualInvoice
{
    public function __construct(
        private readonly InvoiceGeneratorService $generator,
        private readonly IsolationService $isolation,
        private readonly CustomerNotifier $notifier,
    ) {}

    /**
     * @return array{invoice: Invoice, isolating: bool}
     *
     * @throws ValidationException
     */
    public function handle(Customer $customer, CarbonImmutable $periodStart, CarbonImmutable $periodEnd, CarbonImmutable $dueDate, ?int $amount, User $actor): array
    {
        $customer->loadMissing('package');

        if ($customer->trashed() || $customer->status === CustomerStatus::Inactive) {
            throw ValidationException::withMessages(['period_start' => 'Pelanggan nonaktif tidak dapat ditagih.']);
        }

        $total = $amount ?? $customer->package->price;

        if ($total <= 0) {
            throw ValidationException::withMessages(['amount' => 'Jumlah tagihan harus lebih dari Rp 0.']);
        }

        if ($existing = $this->generator->existingFor($customer, $periodEnd->startOfDay())) {
            throw ValidationException::withMessages(['period_end' => "Periode yang berakhir {$periodEnd->format('d/m/Y')} sudah punya tagihan {$existing->invoice_number}."]);
        }

        $invoice = $this->generator->issueManually($customer, $periodStart, $periodEnd, $dueDate, $total, $this->generator->prorataMatching($customer, $periodStart, $periodEnd, $total));

        activity('Invoice')->causedBy($actor)->performedOn($invoice)->withProperties([
            'invoice' => $invoice->invoice_number,
            'jatuh_tempo' => $dueDate->toDateString(),
            'periode' => $periodStart->toDateString().' s.d. '.$periodEnd->toDateString(),
        ])->log("Tagihan manual {$invoice->invoice_number} untuk {$customer->name} (jatuh tempo {$dueDate->format('d/m/Y')})");

        $overdue = $dueDate->startOfDay()->lessThan(CarbonImmutable::today());
        $isolating = $overdue && $this->isolation->shouldIsolate($customer->refresh());

        if ($isolating) {
            IsolateCustomerJob::dispatch($customer);
        } elseif (! $overdue) {
            $this->notifier->invoiceIssued($invoice->setRelation('customer', $customer));
        }

        return ['invoice' => $invoice, 'isolating' => $isolating];
    }
}
