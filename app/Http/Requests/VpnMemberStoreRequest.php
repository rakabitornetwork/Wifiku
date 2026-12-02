<?php

namespace App\Http\Requests;

use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;

/**
 * Admin membuat member VPN secara manual, mis. untuk pelanggan lama yang akunnya berasal dari impor router.
 */
class VpnMemberStoreRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $whatsapp = preg_replace('/\D+/', '', (string) $this->input('whatsapp'));

        if (str_starts_with($whatsapp, '0')) {
            $whatsapp = '62'.substr($whatsapp, 1);
        }

        $this->merge([
            'whatsapp' => $whatsapp,
            'email' => strtolower(trim((string) $this->input('email'))),
            'password' => filled($this->input('password')) ? $this->input('password') : null,
        ]);
    }

    /**
     * @return array<string, ValidationRule|array<mixed>|string>
     */
    public function rules(): array
    {
        return [
            'name' => ['required', 'string', 'max:100'],
            'email' => ['required', 'email:rfc', 'max:255', 'unique:vpn_members,email'],
            'whatsapp' => ['required', 'string', 'regex:/^62\d{8,13}$/'],
            'password' => ['nullable', 'string', Password::min(8)],
            'account_ids' => ['array', 'max:50'],
            'account_ids.*' => ['integer', 'distinct', Rule::exists('vpn_accounts', 'id')->whereNull('vpn_member_id')],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'email.unique' => 'Email ini sudah dipakai member lain.',
            'whatsapp.regex' => 'Nomor WhatsApp tidak valid (contoh: 081234567890).',
            'account_ids.*.exists' => 'Salah satu akun yang dipilih sudah dimiliki member lain.',
        ];
    }
}
