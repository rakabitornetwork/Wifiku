<?php

namespace App\Http\Controllers;

use App\Enums\VpnAccountStatus;
use App\Http\Requests\VpnMemberStoreRequest;
use App\Http\Requests\VpnMemberUpdateRequest;
use App\Jobs\Vpn\SyncVpnAccountJob;
use App\Models\VpnAccount;
use App\Models\VpnMember;
use App\Services\Settings\SettingService;
use App\Services\Whatsapp\VpnNotifier;
use App\Support\Toast;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Password;
use Illuminate\Support\Str;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Admin: mengelola pelanggan VPN Tunnel, baik yang mendaftar sendiri lewat landing page maupun yang dibuat manual.
 */
class VpnMemberController extends Controller
{
    public function index(Request $request): Response
    {
        $search = trim((string) $request->query('search'));
        $status = in_array($request->query('status'), ['active', 'inactive'], true) ? (string) $request->query('status') : '';

        $members = VpnMember::query()
            ->withCount([
                'accounts',
                'accounts as active_accounts_count' => fn ($query) => $query->where('status', VpnAccountStatus::Active),
                'accounts as pending_accounts_count' => fn ($query) => $query->where('status', VpnAccountStatus::Pending),
            ])
            ->when($search !== '', fn ($query) => $query->where(fn ($inner) => $inner
                ->where('name', 'like', "%{$search}%")
                ->orWhere('email', 'like', "%{$search}%")
                ->orWhere('whatsapp', 'like', "%{$search}%")))
            ->when($status !== '', fn ($query) => $query->where('is_active', $status === 'active'))
            ->latest('id')
            ->tap(fn ($query) => $this->applySort($query, [
                'name' => 'name',
                'email' => 'email',
                'accounts' => 'accounts_count',
                'created_at' => 'created_at',
                'last_login_at' => 'last_login_at',
                'status' => 'is_active',
            ]))
            ->paginate($this->perPage(15))
            ->withQueryString();

        return Inertia::render('Vpn/Members', [
            'members' => $members,
            'search' => $search,
            'status' => $status,
            'maxAccounts' => (int) app(SettingService::class)->get('vpn', 'member_max_accounts'),
            // Akun yang belum punya member (umumnya hasil impor router) dan bisa dihubungkan ke member baru.
            'unassignedAccounts' => VpnAccount::query()
                ->with('server:id,name')
                ->whereNull('vpn_member_id')
                ->orderBy('name')
                ->get(['id', 'vpn_server_id', 'name', 'username', 'remote_address', 'status', 'adopted'])
                ->map(fn (VpnAccount $account): array => [
                    'id' => $account->id,
                    'name' => $account->name,
                    'username' => $account->username,
                    'remote_address' => $account->remote_address,
                    'status' => $account->status->value,
                    'adopted' => $account->adopted,
                    'server' => $account->server?->name,
                ]),
        ]);
    }

    /**
     * Buat member secara manual dan hubungkan akun VPN yang sudah ada (mis. hasil impor) kepadanya.
     * Tanpa password, member menerima tautan atur password lewat WhatsApp. Batas akun per member tidak berlaku
     * di sini karena batas itu hanya untuk akun yang dibuat member sendiri.
     */
    public function store(VpnMemberStoreRequest $request, VpnNotifier $notifier): RedirectResponse
    {
        $data = $request->validated();
        $withoutPassword = blank($data['password']);

        $member = DB::transaction(function () use ($data, $withoutPassword): VpnMember {
            $member = VpnMember::create([
                'name' => $data['name'],
                'email' => $data['email'],
                'whatsapp' => $data['whatsapp'],
                'password' => $withoutPassword ? Str::password(32) : $data['password'],
                'is_active' => true,
            ]);

            VpnAccount::query()
                ->whereIn('id', $data['account_ids'] ?? [])
                ->whereNull('vpn_member_id')
                ->lockForUpdate()
                ->get()
                ->each(fn (VpnAccount $account) => $account->update([
                    'vpn_member_id' => $member->id,
                    // Notifikasi tagihan akun dikirim ke nomor akun; isi dengan nomor member bila masih kosong.
                    'whatsapp' => $account->whatsapp ?: $member->whatsapp,
                ]));

            return $member;
        });

        $linked = $member->accounts()->count();
        $message = "Member {$member->name} dibuat".($linked > 0 ? " dan {$linked} akun VPN dihubungkan" : '').'.';

        if ($withoutPassword) {
            $status = Password::broker('members')->sendResetLink(
                ['email' => $member->email],
                fn (VpnMember $target, string $token) => $notifier->passwordReset($target, route('vpn-member.password.reset', ['token' => $token, 'email' => $target->email])),
            );

            $message .= $status === Password::RESET_LINK_SENT
                ? " Tautan atur password dikirim ke WhatsApp {$member->whatsapp}."
                : ' Tautan atur password gagal dikirim; kirim ulang lewat tombol kunci.';
        }

        Toast::success($message);

        return back();
    }

    public function update(VpnMemberUpdateRequest $request, VpnMember $member): RedirectResponse
    {
        $data = $request->safe()->only(['name', 'email', 'whatsapp', 'is_active']);
        $deactivating = $member->is_active && ! $data['is_active'];

        $member->update($data);

        $cut = 0;

        if ($deactivating && $request->boolean('disable_accounts')) {
            $cut = $this->disableAccounts($member);
        }

        Toast::success($cut > 0
            ? "Member diperbarui dan {$cut} akun VPN-nya dinonaktifkan (tunnel diputus lewat antrean)."
            : 'Data member diperbarui.');

        return back();
    }

    /**
     * Nonaktifkan manual semua akun aktif milik member; tidak akan dibuka otomatis oleh pembayaran.
     */
    private function disableAccounts(VpnMember $member): int
    {
        $accounts = $member->accounts()->with('server:id,router_id')->where('status', VpnAccountStatus::Active)->get();

        $accounts->each(function (VpnAccount $account): void {
            $account->update(['status' => VpnAccountStatus::Disabled, 'auto_disabled_at' => null]);

            SyncVpnAccountJob::dispatch($account->id, $account->server->router_id);
        });

        return $accounts->count();
    }

    /**
     * Kirim tautan reset password ke WhatsApp member, hasilnya dilaporkan apa adanya kepada admin.
     */
    public function sendResetLink(VpnMember $member, VpnNotifier $notifier): RedirectResponse
    {
        $status = Password::broker('members')->sendResetLink(
            ['email' => $member->email],
            fn (VpnMember $target, string $token) => $notifier->passwordReset($target, route('vpn-member.password.reset', ['token' => $token, 'email' => $target->email])),
        );

        match ($status) {
            Password::RESET_LINK_SENT => Toast::success("Tautan reset dikirim ke WhatsApp {$member->whatsapp}."),
            Password::RESET_THROTTLED => Toast::error('Tautan baru saja dikirim. Tunggu sekitar satu menit sebelum mengirim lagi.'),
            default => Toast::error('Tautan reset tidak dapat dikirim.'),
        };

        return back();
    }

    public function destroy(VpnMember $member): RedirectResponse
    {
        if ($member->accounts()->exists()) {
            Toast::error('Member masih memiliki akun VPN. Hapus akunnya lebih dulu, atau nonaktifkan member.');

            return back();
        }

        $member->delete();

        Toast::success('Member dihapus.');

        return back();
    }
}
