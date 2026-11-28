<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Ubah ID pelanggan lama (TT-YYMM-0001) menjadi format baru (IDPYYMM0001).
     */
    public function up(): void
    {
        $this->convert('TT-', '/^TT-(\d{4})-(\d{4})$/', 'IDP$1$2');
    }

    /**
     * Kembalikan ke format lama (IDPYYMM0001 menjadi TT-YYMM-0001).
     */
    public function down(): void
    {
        $this->convert('IDP', '/^IDP(\d{4})(\d{4})$/', 'TT-$1-$2');
    }

    private function convert(string $fromPrefix, string $pattern, string $replacement): void
    {
        DB::transaction(function () use ($fromPrefix, $pattern, $replacement): void {
            DB::table('customers')
                ->where('customer_code', 'like', $fromPrefix.'%')
                ->orderBy('id')
                ->select(['id', 'customer_code'])
                ->each(function (object $customer) use ($pattern, $replacement): void {
                    if (! preg_match($pattern, $customer->customer_code)) {
                        return;
                    }

                    DB::table('customers')
                        ->where('id', $customer->id)
                        ->update(['customer_code' => preg_replace($pattern, $replacement, $customer->customer_code)]);
                });
        });
    }
};
