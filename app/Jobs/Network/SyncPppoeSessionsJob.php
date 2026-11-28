<?php

namespace App\Jobs\Network;

use App\Actions\Router\RecordPppoeUsage;
use App\Actions\Router\SyncPppoeSessions;
use App\Models\Router;
use Illuminate\Contracts\Queue\ShouldBeUnique;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Queue\Queueable;
use Illuminate\Queue\Middleware\WithoutOverlapping;
use Throwable;

/**
 * Membaca sesi PPPoE aktif satu router tiap menit untuk status online/offline pelanggan. Router yang tidak
 * terjangkau dilewati (status router sendiri dipantau CheckRouterStatusJob) dan data lama dibiarkan apa adanya.
 */
class SyncPppoeSessionsJob implements ShouldBeUnique, ShouldQueue
{
    use Queueable;

    public int $tries = 1;

    public int $timeout = 30;

    public int $uniqueFor = 120;

    public function __construct(public Router $router) {}

    public function uniqueId(): string
    {
        return (string) $this->router->id;
    }

    /**
     * @return array<int, object>
     */
    public function middleware(): array
    {
        return [(new WithoutOverlapping('router:'.$this->router->id))->releaseAfter(10)->expireAfter(45)];
    }

    public function handle(SyncPppoeSessions $syncPppoeSessions, RecordPppoeUsage $recordPppoeUsage): void
    {
        try {
            $syncPppoeSessions->handle($this->router);
        } catch (Throwable $exception) {
            report($exception);
        }

        try {
            $recordPppoeUsage->handle($this->router);
        } catch (Throwable $exception) {
            report($exception);
        }
    }
}
