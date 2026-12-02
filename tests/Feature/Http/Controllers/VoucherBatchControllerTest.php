<?php

namespace Tests\Feature\Http\Controllers;

use App\Enums\VoucherBatchStatus;
use App\Enums\VoucherStatus;
use App\Jobs\Voucher\GenerateVoucherBatchJob;
use App\Models\HotspotProfile;
use App\Models\Reseller;
use App\Models\Router;
use App\Models\Setting;
use App\Models\Voucher;
use App\Models\VoucherBatch;
use App\Services\Mikrotik\MikrotikConnectionException;
use App\Services\Mikrotik\RouterOsClient;
use App\Services\Mikrotik\RouterOsClientFactory;
use App\Services\Settings\SettingService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Queue;
use Inertia\Testing\AssertableInertia as Assert;
use Tests\Concerns\CreatesUsers;
use Tests\Support\FakesRouterOs;
use Tests\TestCase;

class VoucherBatchControllerTest extends TestCase
{
    use CreatesUsers;
    use FakesRouterOs;
    use RefreshDatabase;

    /**
     * @return array<string, mixed>
     */
    private function validPayload(HotspotProfile $profile, array $overrides = []): array
    {
        return [
            'hotspot_profile_id' => $profile->id,
            'quantity' => 50,
            'prefix' => 'wf',
            'code_length' => 6,
            'charset' => 'alphanumeric',
            ...$overrides,
        ];
    }

    public function test_lists_batches_with_used_voucher_count(): void
    {
        $batch = VoucherBatch::factory()->create();
        Voucher::factory()->for($batch)->create(['status' => VoucherStatus::Unused]);
        Voucher::factory()->for($batch)->create(['status' => VoucherStatus::Active]);

        $this->actingAs($this->admin())->get('/hotspot/batches')->assertInertia(
            fn (Assert $page) => $page->component('Hotspot/Batches/Index')->where('batches.data.0.vouchers_count', 2)->where('batches.data.0.used_count', 1),
        );
    }

    public function test_create_form_offers_only_active_profiles_and_resellers(): void
    {
        HotspotProfile::factory()->create(['is_active' => true]);
        HotspotProfile::factory()->create(['is_active' => false]);
        Reseller::factory()->create(['is_active' => false]);

        $this->actingAs($this->admin())->get('/hotspot/batches/create')->assertInertia(
            fn (Assert $page) => $page->has('profiles', 1)->has('resellers', 0)->has('charsets', 4),
        );
    }

    public function test_store_queues_generation_and_redirects_to_the_batch(): void
    {
        Queue::fake();
        $profile = HotspotProfile::factory()->create();
        $admin = $this->admin();

        $this->actingAs($admin)->post('/hotspot/batches', $this->validPayload($profile))->assertRedirect();

        $batch = VoucherBatch::sole();
        $this->assertSame(VoucherBatchStatus::Queued, $batch->status);
        $this->assertSame($profile->router_id, $batch->router_id);
        $this->assertSame($admin->id, $batch->created_by);
        $this->assertMatchesRegularExpression('/^VC-\d{6}-[A-Z0-9]{4}$/', $batch->batch_code);
        Queue::assertPushed(GenerateVoucherBatchJob::class, fn (GenerateVoucherBatchJob $job): bool => $job->voucherBatch->is($batch));
    }

    public function test_store_rejects_inactive_profile_and_out_of_range_quantity(): void
    {
        Queue::fake();
        $inactive = HotspotProfile::factory()->create(['is_active' => false]);

        $this->actingAs($this->admin())->post('/hotspot/batches', $this->validPayload($inactive, ['quantity' => 5000, 'charset' => 'emoji']))
            ->assertSessionHasErrors(['hotspot_profile_id', 'quantity', 'charset']);

        Queue::assertNothingPushed();
    }

    public function test_show_reports_progress_and_status_counts(): void
    {
        $batch = VoucherBatch::factory()->create(['quantity' => 3, 'generated_count' => 3]);
        Voucher::factory()->count(2)->for($batch)->create(['status' => VoucherStatus::Unused]);
        Voucher::factory()->for($batch)->create(['status' => VoucherStatus::Active]);

        $this->actingAs($this->admin())->get("/hotspot/batches/{$batch->id}?status=unused")->assertInertia(
            fn (Assert $page) => $page
                ->component('Hotspot/Batches/Show')
                ->where('stats.unused', 2)
                ->where('stats.active', 1)
                ->has('vouchers.data', 2),
        );
    }

    public function test_print_page_embeds_login_url_from_settings(): void
    {
        $batch = VoucherBatch::factory()->create();
        Voucher::factory()->count(2)->for($batch)->create();
        Setting::create(['group' => 'hotspot', 'key' => 'login_url', 'value' => 'http://wifi.local/login']);

        $this->actingAs($this->admin())->get("/hotspot/batches/{$batch->id}/print?layout=thermal58")->assertInertia(
            fn (Assert $page) => $page->component('Print/Vouchers')->where('loginUrl', 'http://wifi.local/login')->has('vouchers', 2)->has('vouchers.0.code'),
        );
    }

    public function test_print_page_only_includes_unused_vouchers(): void
    {
        $batch = VoucherBatch::factory()->create();
        Voucher::factory()->count(2)->for($batch)->create(['status' => VoucherStatus::Unused]);
        Voucher::factory()->for($batch)->create(['status' => VoucherStatus::Active]);
        Voucher::factory()->for($batch)->create(['status' => VoucherStatus::Expired]);

        $this->actingAs($this->admin())->get("/hotspot/batches/{$batch->id}/print")->assertInertia(
            fn (Assert $page) => $page->has('vouchers', 2),
        );
    }

    public function test_print_page_prefers_router_login_url_over_global_setting(): void
    {
        $batch = VoucherBatch::factory()->create();
        $batch->router->update(['hotspot_login_url' => 'http://10.5.50.1/login']);
        Setting::create(['group' => 'hotspot', 'key' => 'login_url', 'value' => 'http://wifi.local/login']);

        $this->actingAs($this->admin())->get("/hotspot/batches/{$batch->id}/print")->assertInertia(
            fn (Assert $page) => $page->where('loginUrl', 'http://10.5.50.1/login'),
        );
    }

    public function test_print_page_uses_hotspot_address_of_the_batch_server(): void
    {
        $batch = VoucherBatch::factory()->create(['server' => 'hs-vlan-resa']);
        $batch->router->update(['hotspot_login_url' => 'http://10.5.50.1/login']);
        $fake = $this->fakeRouterOs($batch->router);
        $fake->seed('/ip/hotspot', ['name' => 'hs-vlan-hs', 'profile' => 'hsprof1']);
        $fake->seed('/ip/hotspot', ['name' => 'hs-vlan-resa', 'profile' => 'hsprof4']);
        $fake->seed('/ip/hotspot/profile', ['name' => 'hsprof1', 'hotspot-address' => '10.5.50.1', 'dns-name' => 'hs.sendy']);
        $fake->seed('/ip/hotspot/profile', ['name' => 'hsprof4', 'hotspot-address' => '10.5.80.1', 'dns-name' => 'hs.resa']);

        $this->actingAs($this->admin())->get("/hotspot/batches/{$batch->id}/print")->assertInertia(
            fn (Assert $page) => $page->where('loginUrl', 'http://10.5.80.1/login'),
        );
    }

    public function test_print_page_uses_dns_name_when_hotspot_address_is_unset(): void
    {
        $batch = VoucherBatch::factory()->create(['server' => 'hotspot1']);
        $fake = $this->fakeRouterOs($batch->router);
        $fake->seed('/ip/hotspot', ['name' => 'hotspot1', 'profile' => 'default']);
        $fake->seed('/ip/hotspot/profile', ['name' => 'default', 'hotspot-address' => '0.0.0.0', 'dns-name' => 'isdon.net']);

        $this->actingAs($this->admin())->get("/hotspot/batches/{$batch->id}/print")->assertInertia(
            fn (Assert $page) => $page->where('loginUrl', 'http://isdon.net/login'),
        );
    }

    public function test_print_page_falls_back_to_router_url_when_router_is_unreachable(): void
    {
        $batch = VoucherBatch::factory()->create(['server' => 'hs-vlan-resa']);
        $batch->router->update(['hotspot_login_url' => 'http://10.5.50.1/login']);
        $this->fakeRouterOs($batch->router)->failWith = new MikrotikConnectionException('timeout');

        $this->actingAs($this->admin())->get("/hotspot/batches/{$batch->id}/print")->assertInertia(
            fn (Assert $page) => $page->where('loginUrl', 'http://10.5.50.1/login'),
        );
    }

    public function test_assigns_hotspot_server_to_batch_without_server(): void
    {
        $batch = VoucherBatch::factory()->create(['server' => null]);
        $this->fakeRouterOs($batch->router)->seed('/ip/hotspot', ['name' => 'hs-vlan-resa', 'profile' => 'hsprof4']);

        $this->actingAs($this->admin())->patch("/hotspot/batches/{$batch->id}/server", ['server' => 'hs-vlan-resa'])->assertRedirect();

        $this->assertSame('hs-vlan-resa', $batch->fresh()->server);
    }

    public function test_rejects_server_that_does_not_exist_on_router(): void
    {
        $batch = VoucherBatch::factory()->create(['server' => null]);
        $this->fakeRouterOs($batch->router)->seed('/ip/hotspot', ['name' => 'hs-vlan-resa', 'profile' => 'hsprof4']);

        $this->actingAs($this->admin())->patch("/hotspot/batches/{$batch->id}/server", ['server' => 'hs-salah'])->assertRedirect();

        $this->assertNull($batch->fresh()->server);
    }

    public function test_does_not_change_server_of_batch_already_bound_to_a_server(): void
    {
        $batch = VoucherBatch::factory()->create(['server' => 'hs-vlan-hs']);
        $this->fakeRouterOs($batch->router)->seed('/ip/hotspot', ['name' => 'hs-vlan-resa', 'profile' => 'hsprof4']);

        $this->actingAs($this->admin())->patch("/hotspot/batches/{$batch->id}/server", ['server' => 'hs-vlan-resa'])->assertRedirect();

        $this->assertSame('hs-vlan-hs', $batch->fresh()->server);
    }

    public function test_server_stays_empty_when_router_is_unreachable(): void
    {
        $batch = VoucherBatch::factory()->create(['server' => null]);
        $this->fakeRouterOs($batch->router)->failWith = new MikrotikConnectionException('timeout');

        $this->actingAs($this->admin())->patch("/hotspot/batches/{$batch->id}/server", ['server' => 'hs-vlan-resa'])->assertRedirect();

        $this->assertNull($batch->fresh()->server);
    }

    public function test_print_page_logs_warning_when_login_address_cannot_be_read(): void
    {
        Log::spy();
        $batch = VoucherBatch::factory()->create(['server' => 'hs-vlan-resa']);
        $this->fakeRouterOs($batch->router)->failWith = new MikrotikConnectionException('timeout');

        $this->actingAs($this->admin())->get("/hotspot/batches/{$batch->id}/print")->assertOk();

        Log::shouldHaveReceived('warning')->once()->withArgs(fn (string $message): bool => str_contains($message, 'timeout') && str_contains($message, $batch->batch_code));
    }

    public function test_print_page_connects_with_full_router_credentials(): void
    {
        $batch = VoucherBatch::factory()->create(['server' => 'hs-vlan-resa']);
        $batch->router->update(['username' => 'api-user', 'api_port' => 1928]);
        $seen = [];
        $inner = $this->app->make(RouterOsClientFactory::class);
        $this->app->instance(RouterOsClientFactory::class, new class($inner, $seen) extends RouterOsClientFactory
        {
            public function __construct(private readonly RouterOsClientFactory $inner, private array &$seen) {}

            public function make(Router $router): RouterOsClient
            {
                $this->seen = ['username' => $router->username, 'port' => $router->api_port];

                return $this->inner->make($router);
            }
        });

        $this->actingAs($this->admin())->get("/hotspot/batches/{$batch->id}/print")->assertOk();

        $this->assertSame(['username' => 'api-user', 'port' => 1928], $seen);
    }

    public function test_print_page_never_uses_router_api_host_as_login_url(): void
    {
        $batch = VoucherBatch::factory()->create();
        $batch->router->update(['host' => '31.57.178.91']);

        $this->actingAs($this->admin())->get("/hotspot/batches/{$batch->id}/print")->assertInertia(
            fn (Assert $page) => $page->where('loginUrl', null),
        );
    }

    public function test_print_page_shows_reseller_contact_or_falls_back_to_company_cs(): void
    {
        $reseller = Reseller::factory()->create(['name' => 'Agen Budi', 'phone' => '081234567890']);
        $withAgent = VoucherBatch::factory()->create(['reseller_id' => $reseller->id]);
        $withoutAgent = VoucherBatch::factory()->create(['reseller_id' => null]);
        (new SettingService)->set('company', 'cs_whatsapp', '6281111111111');

        $this->actingAs($this->admin())->get("/hotspot/batches/{$withAgent->id}/print")->assertInertia(
            fn (Assert $page) => $page->where('contact', ['label' => 'Agen', 'name' => 'Agen Budi', 'phone' => '081234567890']),
        );
        $this->actingAs($this->admin())->get("/hotspot/batches/{$withoutAgent->id}/print")->assertInertia(
            fn (Assert $page) => $page->where('contact', ['label' => 'CS', 'name' => null, 'phone' => '6281111111111']),
        );
    }
}
