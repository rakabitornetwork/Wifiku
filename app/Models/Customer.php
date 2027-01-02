<?php

namespace App\Models;

use App\Enums\BillingCycle;
use App\Enums\CustomerStatus;
use App\Enums\RouterStatus;
use App\Models\Concerns\Audited;
use Database\Factories\CustomerFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

#[Fillable(['customer_code', 'router_id', 'mitra_id', 'package_id', 'odp_id', 'odp_port', 'name', 'whatsapp', 'address', 'village', 'latitude', 'longitude', 'cable_path', 'pppoe_username', 'pppoe_password', 'billing_cycle', 'billing_day', 'due_days', 'installed_at', 'installed_on', 'status', 'promise_to_pay_until', 'isolated_at', 'is_manually_isolated', 'is_isolation_bypassed', 'router_synced_at'])]
#[Hidden(['pppoe_password'])]
class Customer extends Model
{
    /** @use HasFactory<CustomerFactory> */
    use Audited, HasFactory, SoftDeletes;

    /**
     * Atribut yang dicatat di Audit Log (tanpa rahasia).
     *
     * @var list<string>
     */
    protected array $audited = ['customer_code', 'router_id', 'mitra_id', 'package_id', 'odp_id', 'odp_port', 'name', 'whatsapp', 'address', 'village', 'latitude', 'longitude', 'pppoe_username', 'billing_cycle', 'billing_day', 'due_days', 'installed_at', 'installed_on', 'status', 'promise_to_pay_until', 'is_isolation_bypassed'];

    public static function auditName(): string
    {
        return 'Pelanggan';
    }

    /**
     * Get the attributes that should be cast.
     *
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'mitra_id' => 'integer',
            'odp_port' => 'integer',
            'latitude' => 'decimal:7',
            'longitude' => 'decimal:7',
            'cable_path' => 'array',
            'pppoe_password' => 'encrypted',
            'billing_cycle' => BillingCycle::class,
            'billing_day' => 'integer',
            'due_days' => 'integer',
            'installed_at' => 'date',
            'installed_on' => 'date',
            'status' => CustomerStatus::class,
            'promise_to_pay_until' => 'date',
            'isolated_at' => 'datetime',
            'is_manually_isolated' => 'boolean',
            'is_isolation_bypassed' => 'boolean',
            'router_synced_at' => 'datetime',
            'pppoe_online' => 'boolean',
            'pppoe_changed_at' => 'datetime',
        ];
    }

    /**
     * Status koneksi PPPoE; null bila belum terpantau atau router mati, karena data terakhirnya tidak bisa dipercaya.
     */
    public function connectionState(): ?bool
    {
        return $this->isRouterReachable() ? $this->pppoe_online : null;
    }

    public function isRouterReachable(): bool
    {
        return $this->router?->status !== RouterStatus::Offline;
    }

    /**
     * @return BelongsTo<User, $this>
     */
    public function mitra(): BelongsTo
    {
        return $this->belongsTo(User::class, 'mitra_id');
    }

    /**
     * Kontak mitra pemilik pelanggan untuk halaman publik dan bot; null bila pelanggan bukan milik mitra.
     * Pelanggan mitra membayar tunai ke mitra, jadi pembayaran online tidak ditawarkan.
     *
     * @return array{name: string, whatsapp_url: string|null}|null
     */
    public function mitraContact(): ?array
    {
        if ($this->mitra_id === null || $this->mitra === null) {
            return null;
        }

        $number = preg_replace('/\D+/', '', (string) $this->mitra->phone);
        $number = str_starts_with($number, '0') ? '62'.substr($number, 1) : $number;

        return [
            'name' => $this->mitra->name,
            'whatsapp_url' => $number !== ''
                ? 'https://wa.me/'.$number.'?text='.rawurlencode("Halo, saya pelanggan {$this->customer_code}. Saya ingin membayar tagihan internet.")
                : null,
        ];
    }

    /**
     * Pelanggan milik mitra tertentu.
     *
     * @param  Builder<Customer>  $query
     */
    public function scopeOwnedBy(Builder $query, User $mitra): void
    {
        $query->where('customers.mitra_id', $mitra->id);
    }

    /**
     * @return BelongsTo<Router, $this>
     */
    public function router(): BelongsTo
    {
        return $this->belongsTo(Router::class);
    }

    /**
     * @return HasMany<CustomerUsage, $this>
     */
    public function usages(): HasMany
    {
        return $this->hasMany(CustomerUsage::class);
    }

    /**
     * @return BelongsTo<Package, $this>
     */
    public function package(): BelongsTo
    {
        return $this->belongsTo(Package::class);
    }

    /**
     * @return BelongsTo<Odp, $this>
     */
    public function odp(): BelongsTo
    {
        return $this->belongsTo(Odp::class);
    }

    /**
     * @return HasMany<Asset, $this>
     */
    public function assets(): HasMany
    {
        return $this->hasMany(Asset::class);
    }

    /**
     * @return HasMany<Invoice, $this>
     */
    public function invoices(): HasMany
    {
        return $this->hasMany(Invoice::class);
    }

    /**
     * @return HasMany<Payment, $this>
     */
    public function payments(): HasMany
    {
        return $this->hasMany(Payment::class);
    }

    /**
     * @return HasMany<WhatsappMessage, $this>
     */
    public function whatsappMessages(): HasMany
    {
        return $this->hasMany(WhatsappMessage::class);
    }

    /**
     * @return HasMany<PaymentExtension, $this>
     */
    public function paymentExtensions(): HasMany
    {
        return $this->hasMany(PaymentExtension::class);
    }
}
