<?php

namespace App\Http\Requests;

use Illuminate\Foundation\Http\FormRequest;

class ManualInvoiceRequest extends FormRequest
{
    /**
     * @return array<string, list<string>>
     */
    public function rules(): array
    {
        return [
            'period_start' => ['required', 'date_format:Y-m-d'],
            'period_end' => ['required', 'date_format:Y-m-d', 'after_or_equal:period_start'],
            'due_date' => ['required', 'date_format:Y-m-d', 'after_or_equal:period_start'],
            'amount' => ['nullable', 'integer', 'min:1', 'max:100000000'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['period_start' => 'awal periode', 'period_end' => 'akhir periode', 'due_date' => 'jatuh tempo', 'amount' => 'jumlah'];
    }
}
