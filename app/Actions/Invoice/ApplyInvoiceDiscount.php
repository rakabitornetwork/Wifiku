<?php

namespace App\Actions\Invoice;

use App\Enums\DiscountType;
use App\Enums\InvoiceStatus;
use App\Models\Invoice;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ApplyInvoiceDiscount
{
    /**
     * Tetapkan diskon pada invoice yang belum lunas, lalu hitung ulang totalnya (subtotal − diskon + pajak).
     * Diskon yang diberikan menggantikan diskon sebelumnya (nilai 0 menghapus diskon), jadi bisa dikoreksi tanpa menumpuk.
     *
     * Persen dihitung dari subtotal dan dibulatkan ke rupiah. Diskon tidak boleh menyisakan tagihan nol: sisa harus tetap
     * minimal Rp 1 di atas yang sudah dibayar, karena invoice yang lunas hanya lahir dari pembayaran (efek sampingnya
     * seperti buka isolir ada di ApplyPayment). Untuk membebaskan tagihan sepenuhnya, hapus atau batalkan invoice.
     * Invoice dikunci lebih dulu agar tidak berbenturan dengan pembayaran yang sedang dicatat.
     *
     * @throws ValidationException bila invoice sudah lunas/batal atau diskon melebihi batas (kunci `discount_value`).
     */
    public function handle(Invoice $invoice, DiscountType $type, float|int $value, ?string $reason, User $actor): Invoice
    {
        return DB::transaction(function () use ($invoice, $type, $value, $reason, $actor): Invoice {
            $locked = Invoice::whereKey($invoice->id)->lockForUpdate()->firstOrFail();

            if (! in_array($locked->status, [InvoiceStatus::Unpaid, InvoiceStatus::Partial], true)) {
                throw ValidationException::withMessages(['discount_value' => 'Diskon hanya bisa diberikan pada invoice yang belum lunas.']);
            }

            $discount = self::discountFor($locked, $type, $value);
            $maxDiscount = $locked->subtotal + $locked->tax - $locked->amount_paid - 1;

            if ($discount < 0 || $discount > $maxDiscount) {
                throw ValidationException::withMessages(['discount_value' => 'Diskon maksimal Rp '.number_format(max($maxDiscount, 0), 0, ',', '.').' untuk invoice ini (sisa tagihan tidak boleh nol).']);
            }

            $before = $locked->discount;
            $locked->update(['discount' => $discount, 'total' => $locked->subtotal - $discount + $locked->tax]);

            activity('Invoice')
                ->performedOn($locked)
                ->causedBy($actor)
                ->withProperties(['invoice' => $locked->invoice_number, 'type' => $type->value, 'value' => $value, 'discount_before' => $before, 'discount' => $discount, 'total' => $locked->total, 'reason' => $reason])
                ->log('Diskon Rp '.number_format($discount, 0, ',', '.')." ditetapkan untuk {$locked->invoice_number}".(filled($reason) ? " ({$reason})" : ''));

            return $locked;
        });
    }

    /**
     * Nominal diskon dalam rupiah. Persen dihitung dari subtotal; nominal dipakai apa adanya; hari dihitung dari tarif harian
     * invoice: subtotal dibagi jumlah hari periode (inklusif, sama dengan prorata) dikali hari yang dipotong, mis. gangguan
     * atau layanan tidak terpakai. Pada invoice prorata periodenya sudah hanya mencakup hari layanan, jadi tarif hariannya ikut.
     */
    public static function discountFor(Invoice $invoice, DiscountType $type, float|int $value): int
    {
        return match ($type) {
            DiscountType::Percent => (int) round($invoice->subtotal * $value / 100),
            DiscountType::Amount => (int) round($value),
            DiscountType::Days => (int) round($invoice->subtotal * $value / self::periodDays($invoice)),
        };
    }

    public static function periodDays(Invoice $invoice): int
    {
        return max(1, $invoice->period_start->startOfDay()->diffInDays($invoice->period_end->startOfDay()) + 1);
    }

    /**
     * Aturan validasi kolom diskon opsional yang ikut dikirim bersama pencatatan pembayaran. Diskon dipakai bila `discount_value`
     * terisi; `discount_value` 0 menghapus diskon yang ada.
     *
     * @return array<string, list<mixed>>
     */
    public static function rules(?string $type): array
    {
        return [
            'discount_type' => ['nullable', 'required_with:discount_value', Rule::enum(DiscountType::class)],
            'discount_value' => ['nullable', 'numeric', 'min:0', match ($type) {
                DiscountType::Percent->value => 'max:99.99',
                DiscountType::Days->value => 'max:366',
                default => 'max:100000000',
            }],
            'discount_reason' => ['nullable', 'string', 'max:150'],
        ];
    }
}
