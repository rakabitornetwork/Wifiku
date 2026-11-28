<?php

namespace Tests\Feature;

use App\Jobs\Notification\SendTelegramMessageJob;
use App\Models\Router;
use App\Services\Settings\SettingService;
use App\Services\Telegram\TelegramClient;
use App\Services\Telegram\TelegramDeliveryException;
use App\Services\Telegram\TelegramNotifier;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Queue;
use Tests\TestCase;

class TelegramLocalGuardTest extends TestCase
{
    use RefreshDatabase;

    private function configure(): void
    {
        $settings = new SettingService;
        $settings->set('telegram', 'enabled', '1');
        $settings->set('telegram', 'bot_token', '123456789:ABCDEFGHIJKLMNOPQRSTUVWXYZ', encrypted: true);
        $settings->set('telegram', 'chat_id', '-100123456789');
    }

    public function test_local_environment_does_not_send_admin_alerts_or_bot_messages(): void
    {
        Queue::fake();
        Http::fake();
        $this->configure();
        $this->app['env'] = 'local';

        $client = app(TelegramClient::class);
        $this->assertTrue($client->isBlockedHere());
        $this->assertFalse($client->isEnabled());

        app(TelegramNotifier::class)->routerOffline(Router::factory()->create());
        Queue::assertNotPushed(SendTelegramMessageJob::class);

        $this->expectException(TelegramDeliveryException::class);

        try {
            $client->sendTo('123', 'halo');
        } finally {
            Http::assertNothingSent();
        }
    }

    public function test_local_environment_can_be_allowed_explicitly(): void
    {
        $this->configure();
        $this->app['env'] = 'local';
        config(['services.telegram.allow_local' => true]);

        $client = app(TelegramClient::class);
        $this->assertFalse($client->isBlockedHere());
        $this->assertTrue($client->isEnabled());
    }

    public function test_production_and_testing_environments_are_not_blocked(): void
    {
        $this->configure();

        $this->assertFalse(app(TelegramClient::class)->isBlockedHere());

        $this->app['env'] = 'production';
        $this->assertFalse(app(TelegramClient::class)->isBlockedHere());
    }
}
