<?php

namespace App\Actions\Customer;

use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Models\Customer;
use App\Models\Payment;
use App\Models\User;
use Illuminate\Validation\ValidationException;
use InvalidArgumentException;

class AssignCustomerMitra
{
    public const INACTIVE_MITRA_MESSAGE = 'Mitra ini sudah dinonaktifkan; pilih mitra aktif atau Owner.';

    /**
     * Pindahkan kepemilikan pelanggan ke mitra (atau kembali ke Owner bila null).
     * Saat berpindah ke mitra, tagihan online yang belum dibayar dibatalkan karena mitra yang menagih tunai.
     * Pelanggan tidak boleh dipindahkan ke mitra nonaktif (mitra itu tidak bisa login untuk menagih).
     *
     * @throws InvalidArgumentException bila $mitra bukan berrole Mitra.
     * @throws ValidationException bila $mitra sudah dinonaktifkan.
     */
    public function handle(Customer $customer, ?User $mitra): void
    {
        if ($mitra !== null && ! $mitra->isMitra()) {
            throw new InvalidArgumentException('Pemilik pelanggan harus berrole Mitra.');
        }

        if ($mitra !== null && $customer->mitra_id === $mitra->id) {
            return;
        }

        if ($mitra !== null && $mitra->is_active === false) {
            throw ValidationException::withMessages(['mitra_id' => self::INACTIVE_MITRA_MESSAGE]);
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
