<?php

namespace App\Http\Requests;

use App\Services\Whatsapp\CustomerNotifier;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class ManualWhatsappRequest extends FormRequest
{
    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'kind' => ['required', Rule::in([...CustomerNotifier::MANUAL_KINDS, 'custom'])],
            'invoice_id' => ['nullable', 'integer', Rule::requiredIf(in_array($this->input('kind'), ['invoice', 'reminder'], true))],
            'text' => [Rule::requiredIf($this->input('kind') === 'custom'), 'nullable', 'string', 'min:3', 'max:1000'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['kind' => 'jenis pesan', 'invoice_id' => 'invoice', 'text' => 'isi pesan'];
    }
}
