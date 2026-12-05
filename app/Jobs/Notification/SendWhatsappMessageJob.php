<?php

namespace App\Jobs\Notification;

use App\Models\WhatsappMessage;
use App\Services\Telegram\TelegramNotifier;
use App\Services\Whatsapp\WhatsappNotificationService;
use DateTime;
use DateTimeInterface;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Queue\Middleware\RateLimited;
use Illuminate\Support\Carbon;

/**
 * Mengirim satu pesan WhatsApp melalui WhatsappNotificationService.
 * Dibatasi rate limiter "whatsapp" agar pengiriman massal tidak memicu blokir nomor.
 */
class SendWhatsappMessageJob implements ShouldQueue
{
    use Queueable;

    /**
     * Jumlah galat gateway yang diizinkan; penundaan rate limit tidak dihitung.
     */
    public int $maxExceptions = 3;

    /**
     * The number of seconds the job can run before timing out.
     */
    public int $timeout = 20;

    /**
     * @var list<int>
     */
    public array $backoff = [60, 300, 900];

    /**
     * Create a new job instance.
     */
    public function __construct(public WhatsappMessage $whatsappMessage) {}

    /**
     * @return array<int, object>
     */
    public function middleware(): array
    {
        return [new RateLimited('whatsapp')];
    }

    /**
     * Pesan massal tetap dikirim walau antre lama karena rate limit. Batas dihitung dari jadwal kirim (delay), bukan dari saat
     * job dibuat; pesan yang ditunda ke jam buka berikutnya kalau tidak akan langsung dianggap kedaluwarsa.
     */
    public function retryUntil(): DateTime
    {
        $runAt = match (true) {
            $this->delay instanceof DateTimeInterface => Carbon::instance($this->delay),
            is_numeric($this->delay) => now()->addSeconds((int) $this->delay),
            default => now(),
        };

        return $runAt->addHours(6);
    }

    /**
     * Execute the job.
     */
    public function handle(WhatsappNotificationService $whatsapp): void
    {
        $whatsapp->send($this->whatsappMessage->fresh() ?? $this->whatsappMessage);
    }

    /**
     * Setelah semua percobaan habis, beri tahu admin lewat Telegram (bila diaktifkan).
     */
    public function failed(?\Throwable $exception): void
    {
        $message = $this->whatsappMessage->fresh() ?? $this->whatsappMessage;
        $message->redactIfSensitive();

        app(TelegramNotifier::class)->whatsappFailed($message);
    }
}
