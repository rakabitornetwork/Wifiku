<?php

namespace Tests\Feature;

use App\Enums\CustomerStatus;
use App\Models\Customer;
use App\Models\Invoice;
use App\Models\Package;
use App\Models\WhatsappMessage;
use App\Services\Settings\SettingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\Concerns\CreatesUsers;
use Tests\TestCase;

/**
 * Jalur lengkap tanpa antrean palsu: tagihan manual dengan jatuh tempo kemarin mengisolir pelanggan
 * dan langsung (tanpa jeda acak) menyiapkan WhatsApp isolir.
 */
class ManualInvoiceIsolationTest extends TestCase
{
    use CreatesUsers;
    use RefreshDatabase;

    public function test_yesterdays_due_date_isolates_the_customer_and_sends_the_isolation_message_immediately(): void
    {
        $this->travelTo('2026-11-30 09:00');
        $this->app->make(SettingService::class)->set('billing', 'mode', 'postpaid');
        $customer = Customer::factory()->for(Package::factory()->create(['price' => 150000]))->create([
            'billing_day' => 29, 'due_days' => 0, 'installed_at' => '2026-11-01', 'whatsapp' => '6281234567890',
        ]);

        $this->actingAs($this->admin())->post("/customers/{$customer->id}/manual-invoice", [
            'period_start' => '2026-10-29', 'period_end' => '2026-11-28', 'due_date' => '2026-11-29',
        ])->assertSessionHasNoErrors();

        $customer->refresh();
        $this->assertSame(CustomerStatus::Isolated, $customer->status);
        $this->assertNotNull($customer->isolated_at);
        $this->assertSame(1, Invoice::where('customer_id', $customer->id)->count());

        $message = WhatsappMessage::where('type', 'isolir')->sole();
        $this->assertSame($customer->id, $message->customer_id);
        $this->assertNull($message->scheduled_at, 'pesan isolir tidak boleh menunggu jeda acak');
    }
}
