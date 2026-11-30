<?php

namespace App\Http\Requests;

use App\Models\Invoice;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;

class MitraCashPaymentRequest extends FormRequest
{
    /**
     * Invoice harus milik pelanggan mitra yang sedang login. Diperiksa sebelum validasi agar invoice pihak lain
     * selalu dijawab 404 (bukan 422 karena nominal salah), sehingga keberadaannya tidak bocor.
     */
    public function authorize(): bool
    {
        /** @var Invoice $invoice */
        $invoice = $this->route('invoice');
        $invoice->loadMissing('customer');

        abort_if($invoice->customer_id === null || $invoice->customer?->mitra_id !== $this->user()?->id, 404);

        return true;
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'amount' => ['required', 'integer', 'min:1'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'amount.required' => 'Nominal wajib diisi.',
            'amount.integer' => 'Nominal harus berupa angka bulat.',
            'amount.min' => 'Nominal minimal Rp 1.',
        ];
    }
}
