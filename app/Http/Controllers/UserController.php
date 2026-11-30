<?php

namespace App\Http\Controllers;

use App\Enums\InvoiceStatus;
use App\Enums\PaymentMethod;
use App\Enums\PaymentStatus;
use App\Http\Requests\UserRequest;
use App\Models\Payment;
use App\Models\User;
use App\Services\Mitra\MitraInvoiceGenerator;
use App\Services\Whatsapp\AdminNotifier;
use App\Support\Permissions;
use App\Support\Toast;
use Carbon\CarbonImmutable;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;
use LogicException;

class UserController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('Users/Index', [
            'users' => User::query()
                ->with('roles:id,name')
                ->withCount('mitraCustomers')
                ->orderBy('name')
                ->tap(fn ($query) => $this->applySort($query, $this->sortColumns()))
                ->paginate($this->perPage(20))
                ->through(fn (User $user): array => [
                    ...$user->only(['id', 'name', 'email', 'phone', 'is_active', 'last_login_at']),
                    'avatar_url' => $user->avatarUrl(),
                    'role' => $user->roles->first()?->name,
                    'mitra_monthly_fee' => $user->mitra_monthly_fee,
                    'mitra_access_until' => $user->mitra_access_until?->toDateString(),
                    'mitra_customers_count' => $user->mitra_customers_count,
                    'mitra_has_access' => $user->isMitra() ? $user->hasActiveMitraAccess() : null,
                ]),
        ]);
    }

    public function store(UserRequest $request): RedirectResponse
    {
        $role = $request->string('role')->toString();

        // Akun, role, dan invoice aktivasi disimpan bersama: bila salah satunya gagal, tidak ada akun setengah jadi tanpa role.
        [$user, $invoiceError] = DB::transaction(function () use ($request, $role): array {
            $user = User::create([
                ...$request->safe()->only(['name', 'email', 'phone', 'password']),
                ...$this->mitraAttributes($request, $role),
                'is_active' => $request->boolean('is_active', true),
                'email_verified_at' => now(),
            ]);
            $user->syncRoles([$role]);

            return [$user, $this->issueInitialMitraInvoice($user)];
        });

        if ($invoiceError !== null) {
            Toast::error("Pengguna {$user->name} dibuat, tetapi invoice aktivasi belum terbit: {$invoiceError}");
        } else {
            Toast::success("Pengguna {$user->name} dibuat.");
        }

        return back();
    }

    public function update(UserRequest $request, User $user): RedirectResponse
    {
        $role = $request->string('role')->toString();
        $isActive = $request->boolean('is_active');

        if ($this->wouldLeaveNoActiveOwner($user, $role, $isActive)) {
            Toast::error('Harus ada minimal satu Owner aktif.');

            return back();
        }

        if ($user->is($request->user()) && ! $isActive) {
            Toast::error('Anda tidak dapat menonaktifkan akun sendiri.');

            return back();
        }

        if ($user->isMitra() && $role !== Permissions::MITRA_ROLE && $user->mitraCustomers()->exists()) {
            Toast::error('Pindahkan dulu pelanggan milik mitra ini.');

            return back();
        }

        $data = [...$request->safe()->only(['name', 'email', 'phone']), ...$this->mitraAttributes($request, $role, $user)];

        if (filled($request->input('password'))) {
            $data['password'] = $request->input('password');
        }

        $invoiceError = DB::transaction(function () use ($user, $data, $isActive, $role): ?string {
            $user->update([...$data, 'is_active' => $isActive]);
            $user->syncRoles([$role]);

            return $this->issueInitialMitraInvoice($user->refresh());
        });

        if ($invoiceError !== null) {
            Toast::error("Pengguna diperbarui, tetapi invoice aktivasi belum terbit: {$invoiceError}");
        } else {
            Toast::success('Pengguna diperbarui.');
        }

        return back();
    }

    /**
     * Kirim tautan reset password ke WhatsApp pengguna; hasilnya dilaporkan apa adanya kepada Owner.
     */
    public function sendResetLink(User $user, AdminNotifier $notifier): RedirectResponse
    {
        if (blank($user->phone)) {
            Toast::error('Pengguna belum punya nomor telepon. Isi nomornya (format 08xx) lebih dulu.');

            return back();
        }

        $status = Password::sendResetLink(
            ['email' => $user->email, 'is_active' => true],
            fn (User $target, string $token) => $notifier->passwordReset($target, route('password.reset', ['token' => $token, 'email' => $target->email])),
        );

        match ($status) {
            Password::RESET_LINK_SENT => Toast::success("Tautan reset dikirim ke WhatsApp {$user->phone}."),
            Password::RESET_THROTTLED => Toast::error('Tautan baru saja dikirim. Tunggu sekitar satu menit sebelum mengirim lagi.'),
            default => Toast::error('Tautan reset tidak dapat dikirim (akun mungkin dinonaktifkan).'),
        };

        return back();
    }

    public function destroy(Request $request, User $user): RedirectResponse
    {
        if ($user->is($request->user())) {
            Toast::error('Anda tidak dapat menghapus akun sendiri.');

            return back();
        }

        if ($this->wouldLeaveNoActiveOwner($user, '', false)) {
            Toast::error('Harus ada minimal satu Owner aktif.');

            return back();
        }

        if ($user->mitraCustomers()->exists() || $user->mitraInvoices()->exists()) {
            Toast::error('Mitra masih memiliki pelanggan atau riwayat tagihan akses. Pindahkan dulu pelanggannya, lalu nonaktifkan akunnya (jangan dihapus).');

            return back();
        }

        if ($user->voucherBatchesCreated()->exists() || $user->expensesCreated()->exists() || $user->paymentsReceived()->exists()) {
            Toast::error('Pengguna memiliki riwayat transaksi. Nonaktifkan akun saja agar riwayat tetap utuh.');

            return back();
        }

        $user->delete();

        Toast::success('Pengguna dihapus.');

        return back();
    }

    /**
     * Kolom biaya akses mitra; selain role Mitra dikosongkan.
     *
     * Saat mengubah akun, tanggal akses hanya ditulis bila Owner benar-benar mengubahnya dari nilai yang dimuat formulir
     * (`mitra_access_until_original`). Tanpa itu, perpanjangan dari pembayaran yang masuk selagi formulir terbuka akan tertimpa.
     *
     * @return array{mitra_monthly_fee: int, mitra_access_until?: ?string}
     */
    private function mitraAttributes(UserRequest $request, string $role, ?User $user = null): array
    {
        if ($role !== Permissions::MITRA_ROLE) {
            return ['mitra_monthly_fee' => 0, 'mitra_access_until' => null];
        }

        $accessUntil = $this->dateInput($request->input('mitra_access_until'));
        $attributes = ['mitra_monthly_fee' => $request->integer('mitra_monthly_fee')];

        if ($user !== null && $request->has('mitra_access_until_original') && $accessUntil === $this->dateInput($request->input('mitra_access_until_original'))) {
            return $attributes;
        }

        return [...$attributes, 'mitra_access_until' => $accessUntil];
    }

    private function dateInput(mixed $value): ?string
    {
        return filled($value) ? CarbonImmutable::parse($value)->toDateString() : null;
    }

    /**
     * Mitra berbayar yang belum pernah aktif langsung ditagih biaya aktivasi; invoice aktivasi yang masih terbuka disesuaikan
     * ke biaya terbaru agar mitra tidak diminta membayar nominal lama. Kegagalan yang sudah diperkirakan tidak menggagalkan
     * penyimpanan akun; alasannya dikembalikan agar pemanggil menampilkannya kepada Owner (null bila tidak ada masalah).
     */
    private function issueInitialMitraInvoice(User $user): ?string
    {
        if (! $user->isMitra() || $user->mitra_access_until !== null) {
            return null;
        }

        $this->syncOpenInitialInvoiceFee($user);

        if (! $user->is_active || $user->mitra_monthly_fee <= 0) {
            return null;
        }

        try {
            app(MitraInvoiceGenerator::class)->issueInitial($user, CarbonImmutable::today());
        } catch (ValidationException|LogicException $exception) {
            return $exception->getMessage();
        }

        return null;
    }

    /**
     * Invoice aktivasi yang belum dibayar sama sekali mengikuti biaya terbaru; bila biaya jadi gratis, invoice dibatalkan.
     * Invoice yang sudah dicicil dibiarkan karena nominalnya sudah berjalan.
     */
    private function syncOpenInitialInvoiceFee(User $user): void
    {
        $invoice = $user->mitraInvoices()->where('status', InvoiceStatus::Unpaid)->where('amount_paid', 0)->oldest('id')->first();

        if ($invoice === null || $invoice->total === $user->mitra_monthly_fee) {
            return;
        }

        DB::transaction(function () use ($invoice, $user): void {
            $fee = $user->mitra_monthly_fee;

            Payment::query()
                ->where('invoice_id', $invoice->id)
                ->where('method', PaymentMethod::Gateway->value)
                ->where('status', PaymentStatus::Pending->value)
                ->update(['status' => PaymentStatus::Expired->value]);

            if ($fee <= 0) {
                $invoice->update(['status' => InvoiceStatus::Cancelled]);

                return;
            }

            $invoice->update(['subtotal' => $fee, 'total' => $fee]);
            $invoice->items()->update(['unit_price' => $fee, 'amount' => $fee]);
        });
    }

    /**
     * True bila perubahan ini membuat tidak ada lagi Owner yang aktif.
     */
    private function wouldLeaveNoActiveOwner(User $user, string $newRole, bool $newActive): bool
    {
        if (! $user->hasRole('Owner') || ($newRole === 'Owner' && $newActive)) {
            return false;
        }

        return ! User::role('Owner')->where('is_active', true)->whereKeyNot($user->id)->exists();
    }

    /**
     * @return array<string, string|Closure>
     */
    private function sortColumns(): array
    {
        return [
            'name' => 'name',
            'email' => 'email',
            'phone' => 'phone',
            'role' => fn () => DB::table('model_has_roles')
                ->join('roles', 'roles.id', '=', 'model_has_roles.role_id')
                ->where('model_has_roles.model_type', User::class)
                ->whereColumn('model_has_roles.model_id', 'users.id')
                ->select('roles.name')
                ->limit(1),
            'last_login' => 'last_login_at',
            'status' => 'is_active',
        ];
    }
}
