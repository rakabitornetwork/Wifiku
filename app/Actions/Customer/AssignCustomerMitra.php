<?php

namespace App\Actions\Customer;

use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Models\Customer;
use App\Models\Payment;
use App\Models\User;
use InvalidArgumentException;

class AssignCustomerMitra
{
    /**
     * Pindahkan kepemilikan pelanggan ke mitra (atau kembali ke Owner bila null).
     * Saat berpindah ke mitra, tagihan online yang belum dibayar dibatalkan karena mitra yang menagih tunai.
     *
     * @throws InvalidArgumentException bila $mitra bukan berrole Mitra.
     */
    public function handle(Customer $customer, ?User $mitra): void
    {
        if ($mitra !== null && ! $mitra->isMitra()) {
            throw new InvalidArgumentException('Pemilik pelanggan harus berrole Mitra.');
        }

        $customer->mitra_id = $mitra?->id;

        if (! $customer->isDirty('mitra_id')) {
            return;
        }

        $customer->save();

        if ($mitra !== null) {
            Payment::query()
                ->where('customer_id', $customer->id)
                ->where('method', PaymentMethod::Gateway->value)
                ->where('status', PaymentStatus::Pending->value)
                ->update(['status' => PaymentStatus::Expired->value]);
        }
    }
}
