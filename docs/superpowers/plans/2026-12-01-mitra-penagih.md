# Mitra Penagih Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Role baru Mitra yang membayar biaya akses bulanan lewat payment gateway untuk menagih tunai pelanggan miliknya sendiri di area terpisah `/mitra`.

**Architecture:** Mitra = `User` ber-role `Mitra` (spatie), diblokir dari seluruh panel admin oleh middleware dan diarahkan ke area `/mitra` (Inertia + React). Biaya akses meniru tagihan VPN: `invoices.mitra_id`, generator H-N, perpanjangan `users.mitra_access_until` di `ApplyPayment`. Kepemilikan pelanggan = `customers.mitra_id`; pembayaran memotret pemilik di `payments.mitra_id` sehingga laporan mengecualikan uang mitra.

**Tech Stack:** Laravel 13 / PHP 8.4, PHPUnit, spatie/laravel-permission, Inertia + React + TS + Tailwind, SQLite.

**Spec:** `docs/superpowers/specs/2026-12-01-mitra-penagih-design.md`

## Global Constraints

- Ikuti `CLAUDE.md`: `php artisan make:* --no-interaction`, PHPDoc bukan komentar inline, return type eksplisit, kurung kurawal selalu, `vendor/bin/pint --dirty --format agent` sebelum commit.
- Node ada di `~/.local/node` (tidak di PATH): `export PATH="$HOME/.local/node/bin:$PATH"` sebelum `npm run build`. Commit `public/build` bersama perubahan frontend (konvensi repo).
- Commit: `git -c user.name=amon -c user.email=amon@teslatech.my.id commit`, akhiri pesan dengan `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Pesan commit berbahasa Indonesia.
- Semua teks UI & pesan berbahasa Indonesia.
- Nama role persis `Mitra`. Setting persis `billing.mitra_invoice_days_before`, default `'3'`, rules `['required','integer','between:1,30']`.
- Tanggal dibandingkan dalam zona `Asia/Jakarta` (APP_TIMEZONE). Akses berlaku **sampai dan termasuk** `mitra_access_until`.
- Data pelanggan/invoice milik mitra lain dari route `/mitra/...` → **404**, bukan 403.
- `tests/TestCase.php` sudah memasang `Http::preventStrayRequests()` dan fake router; jangan panggil jaringan nyata.
- Jangan menambah dependency.

## Review Focus

1. **Mitra dengan fee 0** → `mitra_access_until` null tetapi akses harus terbuka (gratis). Tes di Task 1 (`test_mitra_with_zero_fee_always_has_access`).
2. **Mitra dinonaktifkan saat sesi masih login** → request berikutnya ke `/mitra` harus logout + redirect login. Tes di Task 2 (`test_deactivated_mitra_session_is_logged_out`).
3. **Hari terakhir masa akses** (`mitra_access_until` = hari ini) → masih aktif; besok terkunci. Tes di Task 1 (`test_access_is_inclusive_of_last_day`).
4. **Mitra mencatat tunai dua kali cepat untuk invoice sama** → percobaan kedua ditolak oleh validasi sisa tagihan di `RecordCashPayment`, tidak dobel. Tes di Task 5 (`test_second_cash_payment_beyond_outstanding_is_rejected`).
5. **POST langsung ke `/isolir/{kode}/pay` untuk pelanggan mitra** (melewati UI) → ditolak di server. Tes di Task 3 (`test_online_payment_is_refused_for_mitra_customer`) dan Task 7 (`test_isolir_pay_endpoint_refuses_mitra_customer`).

---

### Task 1: Skema, role, model & setting

**Files:**
- Create: `database/migrations/2026_12_01_000100_add_mitra_columns.php`
- Modify: `app/Enums/PaymentStatus.php`, `app/Support/Permissions.php` (`byRole()` + konstanta role), `app/Models/User.php`, `app/Models/Customer.php`, `app/Models/Invoice.php`, `app/Models/Payment.php`, `app/Support/SettingDefinitions.php`, `tests/Concerns/CreatesUsers.php`
- Test: `tests/Feature/Mitra/MitraModelTest.php`

**Interfaces — Produces:**
- Kolom: `customers.mitra_id` (FK users, nullOnDelete, index), `users.mitra_monthly_fee` (unsignedInteger default 0), `users.mitra_access_until` (date nullable), `invoices.mitra_id` (FK users, restrictOnDelete) + unique `['mitra_id','period_start']`, `payments.mitra_id` (FK users, restrictOnDelete, index).
- `PaymentStatus::Voided = 'voided'`.
- `Permissions::MITRA_ROLE = 'Mitra'`; `byRole()` menambah `'Mitra' => []`. (`all()` memfilter konstanta selain permission: kecualikan `MITRA_ROLE` seperti `OWNER_ONLY`.)
- `User`: fillable + cast `mitra_monthly_fee` int, `mitra_access_until` `date:Y-m-d`; `isMitra(): bool`; `hasActiveMitraAccess(?CarbonImmutable $today = null): bool` (fee 0 → true; selain itu `mitra_access_until !== null && >= today`); `mitraCustomers(): HasMany<Customer>` (fk `mitra_id`); `mitraInvoices(): HasMany<Invoice>` (fk `mitra_id`). Tambah `mitra_monthly_fee`, `mitra_access_until` ke `$audited`.
- `Customer`: fillable + audited `mitra_id`; `mitra(): BelongsTo<User>`; `scopeOwnedBy(Builder $q, User $mitra)`.
- `Invoice`: fillable + audited `mitra_id`; `mitra(): BelongsTo<User>`.
- `Payment`: fillable `mitra_id`; `mitra(): BelongsTo<User>`.
- `CreatesUsers::mitra(int $fee = 100000, ?string $accessUntil = '+10 days'): User` → user ber-role Mitra, `phone` `'6281200000001'`-style unik, akses aktif.

- [ ] **Step 1: Tes gagal** — `MitraModelTest`:
  - `test_mitra_with_zero_fee_always_has_access`: fee 0, until null → `hasActiveMitraAccess()` true.
  - `test_access_is_inclusive_of_last_day`: until = today → true; `hasActiveMitraAccess(today+1)` → false.
  - `test_owned_by_scope_returns_only_that_mitras_customers`: 2 mitra, masing-masing 1 pelanggan + 1 pelanggan Amon → scope mengembalikan tepat 1 id.
  - `test_mitra_role_has_no_admin_permissions`: `$mitra->getAllPermissions()` kosong; `isMitra()` true; owner `isMitra()` false.
- [ ] **Step 2:** `php artisan test --compact tests/Feature/Mitra/MitraModelTest.php` → FAIL (kolom/metode belum ada).
- [ ] **Step 3:** Implementasi migrasi (`php artisan make:migration add_mitra_columns --no-interaction`, rename ke nama di atas), enum, Permissions, model, setting `billing.mitra_invoice_days_before` (label "Terbitkan tagihan akses mitra sebelum masa akses habis (hari)") di sebelah `billing.vpn_invoice_days_before`, helper tes.
- [ ] **Step 4:** Tes Task 1 PASS; `php artisan test --compact tests/Feature/Database tests/Feature/Models` tetap PASS.
- [ ] **Step 5:** Pint, commit "Mitra: skema, role, dan model dasar".

### Task 2: Pembatasan akses & arah login

**Files:**
- Create: `app/Http/Middleware/EnsureNotMitra.php`, `app/Http/Middleware/EnsureMitra.php`, `app/Http/Middleware/EnsureMitraAccessActive.php`
- Modify: `bootstrap/app.php` (alias `not-mitra`, `mitra`, `mitra.access`), `routes/web.php` (pasang `not-mitra` di grup `Route::middleware('auth')` baris ~156; tambah grup `/mitra` kosong berisi route placeholder `mitra.customers` yang dipakai Task 5), `app/Http/Controllers/Auth/LoginController.php`
- Test: `tests/Feature/Mitra/MitraAccessTest.php`

**Interfaces — Produces:** alias middleware `mitra`, `mitra.access`; route name `mitra.customers` (`GET /mitra`), `mitra.billing` (`GET /mitra/tagihan-akses`) — controller diisi di Task 5; untuk Task 2 cukup controller `App\Http\Controllers\Mitra\MitraCustomerController@index` dan `MitraBillingController@index` yang me-render halaman Inertia `Mitra/Customers` & `Mitra/Billing` dengan props kosong.

Perilaku:
- `EnsureNotMitra`: user `isMitra()` → `redirect()->route('mitra.customers')`; untuk `expectsJson()` → 403.
- `EnsureMitra`: bukan Mitra → 403. Mitra `is_active = false` → `Auth::logout()`, invalidate session, redirect `login`.
- `EnsureMitraAccessActive`: `! hasActiveMitraAccess()` → redirect `mitra.billing`. Tidak dipasang di `mitra.billing`, `mitra.billing.pay`, `logout`.
- `LoginController::store`: bila `isMitra()` → `$request->session()->forget('url.intended')` lalu redirect `mitra.customers`.

- [ ] **Step 1: Tes gagal** — `MitraAccessTest`:
  - `test_mitra_is_redirected_away_from_admin_pages`: untuk `/dashboard`, `/customers`, `/invoices`, `/reports`, `/profile` → redirect ke `/mitra`.
  - `test_mitra_json_request_to_admin_route_is_forbidden`: `getJson('/customers/search?q=a')` → 403.
  - `test_login_sends_mitra_to_mitra_area_even_with_intended_admin_url`.
  - `test_staff_cannot_open_mitra_area`: admin → `/mitra` 403.
  - `test_lapsed_mitra_is_sent_to_access_billing`: until kemarin → `/mitra` redirect `/mitra/tagihan-akses`; `/mitra/tagihan-akses` → 200.
  - `test_deactivated_mitra_session_is_logged_out`: actingAs mitra lalu set `is_active=false` → `/mitra` redirect `/login` dan `assertGuest()`.
- [ ] **Step 2:** Jalankan → FAIL.
- [ ] **Step 3:** Implementasi middleware, alias, route, LoginController. Halaman `resources/js/pages/Mitra/Customers.tsx` & `Mitra/Billing.tsx` boleh berupa kerangka minimal (diisi Task 5).
- [ ] **Step 4:** Tes Task 2 PASS + `php artisan test --compact tests/Feature/Auth` PASS.
- [ ] **Step 5:** Pint, commit "Mitra: middleware pembatas akses dan arah login".

### Task 3: Tagihan biaya akses & pembayaran online

**Files:**
- Create: `app/Services/Mitra/MitraInvoiceGenerator.php`, `app/Actions/Mitra/ExtendMitraAccess.php`, `app/Jobs/Billing/GenerateMitraInvoicesJob.php`, `app/Services/Whatsapp/MitraNotifier.php`
- Modify: `app/Actions/Payment/ApplyPayment.php`, `app/Actions/Payment/CreateOnlinePayment.php`, `app/Services/Whatsapp/CustomerNotifier.php` (`invoiceIssued`/`paymentReceived` bercabang ke `MitraNotifier` bila `mitra_id`), `routes/console.php`, `app/Enums/InvoiceItemType.php` (case `MitraAccess = 'mitra_access'` bila enum ini dipakai untuk item; cek sibling VPN)
- Test: `tests/Feature/Mitra/MitraBillingTest.php`

**Interfaces — Produces:**
- `MitraInvoiceGenerator::isDue(User $mitra, CarbonImmutable $today): bool`, `generateFor(User $mitra, CarbonImmutable $today): ?Invoice`, `issueInitial(User $mitra, CarbonImmutable $today): Invoice`. Salin pola `VpnInvoiceGenerator` (periode mulai `access_until+1` atau hari ini bila lewat; panjang 1 bulan `addMonthNoOverflow()->subDay()`; due = `access_until` atau hari ini; retry unique; item "Biaya akses mitra" senilai `mitra_monthly_fee`). Tidak menagih: fee 0, `is_active=false`, bukan Mitra. `issueInitial` hanya bila `mitra_access_until === null` dan belum ada invoice terbuka; due = hari ini.
- `ExtendMitraAccess::handle(Invoice $invoice): void` — aktivasi pertama (until null): `max(period_end, today+1 bulan−1 hari)`; selain itu `max(until, period_end)`. Lalu `MitraNotifier::accessExtended`.
- `MitraNotifier::invoiceIssued(Invoice)`, `paymentReceived(Payment)`, `accessExtended(User)` — teks hardcoded mengikuti gaya `VpnNotifier`, tujuan `users.phone`, link `route('mitra.billing')`. *(Deviasi kecil dari spec §7.4 "template di MessageTemplates": ikuti pola VpnNotifier yang juga hardcoded.)*
- `ApplyPayment`: setelah blok VPN, bila `invoice->mitra_id !== null` → notifikasi + `ExtendMitraAccess` bila Paid, `return true` (tanpa reopen pelanggan). Ubah guard "tanpa pelanggan & tanpa VPN" agar ikut memeriksa `mitra_id`.
- `CreateOnlinePayment::handle`: (a) bila `invoice->customer?->mitra_id !== null` → `ValidationException(['invoice_number' => 'Pelanggan ini membayar tunai melalui mitra.'])` **sebelum** memanggil gateway; (b) dukung invoice mitra: payer = mitra (`name`, `phone`), description `'Biaya akses mitra '.$invoice->invoice_number`, returnUrl `route('mitra.billing')`, email `'mitra'.$id.'@host'`.
- Jadwal: `Schedule::job(new GenerateMitraInvoicesJob)->dailyAt('08:00')->name('generate-mitra-invoices')->onOneServer()->withoutOverlapping(60);`

- [ ] **Step 1: Tes gagal** — `MitraBillingTest`:
  - `test_invoice_is_issued_inside_lead_window` (until today+3, setting 3 → 1 invoice, total = fee, mitra_id terisi, customer_id null).
  - `test_generator_is_idempotent` (dua kali → 1 invoice).
  - `test_zero_fee_and_inactive_mitra_are_not_billed`.
  - `test_initial_invoice_due_today_for_new_mitra`.
  - `test_paid_access_invoice_extends_access` (bayar via `ApplyPayment` pada Payment gateway → `mitra_access_until` = period_end; mitra lapsed jadi aktif).
  - `test_first_activation_counts_a_full_month_from_payment`.
  - `test_online_payment_is_refused_for_mitra_customer` (`Http::fake()` tidak dipanggil: `Http::assertNothingSent()`).
  - `test_online_payment_for_access_invoice_returns_to_mitra_billing` (fake gateway seperti `VpnBillingTest`; assert request berisi returnUrl `/mitra/tagihan-akses`).
  - `test_access_invoice_whatsapp_goes_to_mitra_phone` (assert `WhatsappMessage` ke `users.phone`).
- [ ] **Step 2:** Jalankan → FAIL.
- [ ] **Step 3:** Implementasi sesuai Interfaces.
- [ ] **Step 4:** Tes Task 3 PASS + `php artisan test --compact tests/Feature/Vpn tests/Feature/Actions` PASS (regresi VPN & pembayaran).
- [ ] **Step 5:** Pint, commit "Mitra: tagihan biaya akses bulanan dan pembayaran online".

### Task 4: Snapshot kepemilikan pembayaran & laporan

**Files:**
- Modify: `app/Actions/Payment/RecordCashPayment.php` (isi `mitra_id` = `$invoice->customer?->mitra_id`), `app/Services/Reports/ProfitLossReport.php`, `resources/js/pages/Reports/*` (halaman Laba Rugi: tampilkan baris info "Uang tunai diterima mitra (bukan pendapatan)")
- Test: `tests/Feature/Mitra/MitraReportTest.php`

**Interfaces — Produces:** `ProfitLossReport::forMonth()` — query `billing_by_method` menambah `->whereNull('mitra_id')`; return menambah kunci `'mitra_cash' => int` (sum paid `mitra_id IS NOT NULL` di bulan itu). Perbarui array-shape PHPDoc. `trend()` tidak berubah.

- [ ] **Step 1: Tes gagal**:
  - `test_cash_payment_for_mitra_customer_is_stamped_with_mitra` (dicatat oleh Owner pun tetap ber-`mitra_id`).
  - `test_profit_loss_excludes_mitra_cash_but_includes_access_fee` (pelanggan Amon 100k tunai, pelanggan mitra 150k tunai, invoice akses 50k paid → `billing` 150000, `mitra_cash` 150000).
  - `test_voided_payments_are_not_counted` (status Voided tidak dihitung — query sudah filter Paid; tes penjaga).
- [ ] **Step 2:** FAIL. **Step 3:** Implementasi. **Step 4:** Tes ini + `tests/Feature/DashboardWidgetsTest.php` + tes laporan yang ada PASS.
- [ ] **Step 5:** Pint, build FE, commit "Mitra: pembayaran dipotret per pemilik, laba rugi tanpa uang mitra".

### Task 5: Area mitra `/mitra`

**Files:**
- Create: `app/Http/Controllers/Mitra/MitraCustomerController.php` (lengkapi dari Task 2), `app/Http/Controllers/Mitra/MitraCashPaymentController.php`, `app/Http/Controllers/Mitra/MitraRecapController.php`, `app/Http/Controllers/Mitra/MitraBillingController.php` (lengkapi + `pay`), `app/Http/Requests/MitraCashPaymentRequest.php`, `resources/js/Components/MitraShell.tsx`, `resources/js/pages/Mitra/Customers.tsx`, `resources/js/pages/Mitra/Recap.tsx`, `resources/js/pages/Mitra/Billing.tsx`
- Modify: `routes/web.php`
- Test: `tests/Feature/Mitra/MitraAreaTest.php`

**Routes (grup `prefix('mitra')->name('mitra.')->middleware(['auth','mitra'])`):**
- `GET /` → `customers` (+`mitra.access`): props `customers` paginated 20, pencarian `?search=` nama/kode; tiap baris `{id, customer_code, name, whatsapp, status, package, open_invoices: [{id, invoice_number, due_date, outstanding, is_overdue}], outstanding_total}`. Eager load `package`, `invoices` terbuka. Query **selalu** `Customer::ownedBy($user)`.
- `POST /tagihan/{invoice}/bayar-tunai` → `cash.store` (+`mitra.access`, throttle 30,1): `MitraCashPaymentRequest` `amount` required integer min:1; invoice harus `customer.mitra_id === user.id` dan `customer_id` tidak null, selain itu `abort(404)`; panggil `RecordCashPayment::handle($invoice, $amount, $user)`; Toast sukses; back.
- `GET /rekap?bulan=YYYY-MM` → `recap` (+`mitra.access`): props `month`, `total`, `payments` (paid, `mitra_id = user`, `paid_at` dalam bulan; kolom invoice_number, customer name, amount, paid_at, received_by name).
- `GET /tagihan-akses` → `billing`: props `access_until`, `monthly_fee`, `is_active_access`, `invoices` (mitra_id = user, terbaru dulu, paginated 12), `payment: {available, channels}` (pola `IsolirController`).
- `POST /tagihan-akses/{invoice}/bayar` → `billing.pay` (throttle 10,1): invoice harus `mitra_id === user.id` (404); `channel` required; `CreateOnlinePayment` → redirect `Inertia::location($payment->checkout_url)` seperti `VpnPortalController::pay`.

**Frontend:** `MitraShell` mobile-first (header nama perusahaan + nama mitra, tab Pelanggan / Rekap / Tagihan Akses, logout), meniru `VpnShell`. Customers: kartu per pelanggan, badge status (`StatusBadge`), daftar invoice terbuka, tombol "Catat tunai" → modal nominal (default = sisa), tombol WhatsApp `https://wa.me/{whatsapp}`. Billing: `StatCard` "Akses berlaku sampai", banner merah bila terkunci, tabel invoice, `PaymentChannelPicker` untuk invoice terbuka. Angka pakai `tabular-nums` & `formatRupiah`.

- [ ] **Step 1: Tes gagal** — `MitraAreaTest`:
  - `test_customer_list_shows_only_own_customers` (Inertia `customers.data` count & kode).
  - `test_mitra_records_cash_and_isolated_customer_is_reopened` (`Queue::fake()`; pelanggan Isolated + invoice overdue → POST → invoice Paid, payment `mitra_id`=mitra, `received_by`=mitra, `ReopenCustomerJob` pushed).
  - `test_cash_on_other_mitras_invoice_returns_404`.
  - `test_second_cash_payment_beyond_outstanding_is_rejected` (POST penuh dua kali → kedua `assertSessionHasErrors('amount')`, hanya 1 payment).
  - `test_recap_sums_only_own_paid_payments_in_month`.
  - `test_billing_pay_for_other_mitras_invoice_returns_404`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementasi backend + halaman. **Step 4:** Tes PASS; `npx tsc --noEmit` bersih; `npm run build` sukses.
- [ ] **Step 5:** Pint, commit (termasuk `public/build`) "Mitra: area /mitra (pelanggan, catat tunai, rekap, tagihan akses)".

### Task 6: Sisi Owner — Pengguna & Pelanggan

**Files:**
- Create: `app/Actions/Customer/AssignCustomerMitra.php`, `tests/Feature/Mitra/MitraOwnerAdminTest.php`
- Modify: `app/Http/Requests/UserRequest.php`, `app/Http/Controllers/UserController.php`, `resources/js/pages/Users/Index.tsx`, `app/Http/Requests/CustomerRequest.php`, `app/Http/Controllers/CustomerController.php`, `app/Actions/Customer/CreateCustomer.php`, `app/Actions/Customer/UpdateCustomer.php`, `resources/js/pages/Customers/Form.tsx`, `resources/js/pages/Customers/Index.tsx`, `routes/web.php`

**Interfaces — Produces:**
- `AssignCustomerMitra::handle(Customer $customer, ?User $mitra): void` — set `mitra_id`; bila berubah **ke** mitra (bukan null), semua `payments` pelanggan itu `method=Gateway, status=Pending` → `Expired`. Validasi `$mitra === null || $mitra->isMitra()`.
- `UserRequest`: role `in:Owner,Admin,Teknisi,Mitra`; `mitra_monthly_fee` `required_if:role,Mitra|integer|min:0|max:100000000`; `mitra_access_until` `nullable|date`.
- `UserController::store/update`: simpan dua kolom mitra (null-kan/0 bila bukan Mitra); bila role Mitra, fee > 0, `mitra_access_until` null → `MitraInvoiceGenerator::issueInitial`. Update: bila role lama Mitra → baru bukan Mitra dan `mitraCustomers()->exists()` → `Toast::error('Pindahkan dulu pelanggan milik mitra ini.')` + back. `index` menambah `mitra_monthly_fee`, `mitra_access_until`, `mitra_customers_count` (withCount).
- `CustomerRequest`: `mitra_id` `nullable|integer|exists:users,id` + closure memastikan user ber-role Mitra. `CustomerController::store/update` hanya meneruskan `mitra_id` bila `$request->user()->hasRole('Owner')` (Admin: diabaikan), lewat `AssignCustomerMitra`. `formOptions()` menambah `mitras: [{id,name}]` dan `can_assign_mitra: bool`.
- Daftar pelanggan: filter `?pemilik=` (`''` semua, `'saya'` → `mitra_id null`, angka → mitra id), kolom/badge "Mitra {nama}" (eager `mitra:id,name`).
- Aksi massal Owner: `POST /customers/move-owner` (name `customers.move-owner`, middleware `role:Owner` atau cek manual 403) body `ids[]`, `mitra_id|null` → loop `AssignCustomerMitra`; batas `BULK_LIMIT` yang sudah ada.

- [ ] **Step 1: Tes gagal** — `MitraOwnerAdminTest`:
  - `test_owner_creates_mitra_and_initial_invoice_is_issued`.
  - `test_role_change_away_from_mitra_is_blocked_while_holding_customers`.
  - `test_admin_cannot_change_customer_owner` (Admin PUT dengan `mitra_id` → tetap null).
  - `test_assigning_customer_to_mitra_expires_pending_gateway_payments`.
  - `test_bulk_move_owner_returns_customers_to_owner_and_is_owner_only` (Admin → 403).
  - `test_customer_index_filters_by_owner`.
  - `test_deactivated_mitra_keeps_customers`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementasi + UI (field kondisional di modal Pengguna; select "Mitra pemilik" di form Pelanggan hanya bila `can_assign_mitra`; filter & aksi massal di Index). **Step 4:** Tes PASS + `php artisan test --compact --filter=Customer` & `--filter=User` PASS; build FE.
- [ ] **Step 5:** Pint, commit "Mitra: kelola mitra di Pengguna dan pemilik pelanggan".

### Task 7: Permukaan publik & dashboard

**Files:**
- Modify: `app/Http/Controllers/IsolirController.php`, `resources/js/pages/Public/Isolir.tsx`, `app/Http/Controllers/CustomerPortalController.php` (`dashboard` props), `resources/js/pages/Public/Portal/Dashboard.tsx`, `app/Services/Chat/ChatBot.php` (`billingReply`), `app/Services/Dashboard/DashboardWidgets.php`, `resources/js/Components/dashboard/*` (label mitra di daftar)
- Test: `tests/Feature/Mitra/MitraPublicSurfaceTest.php`

**Interfaces — Produces:**
- Isolir & portal props menambah `mitra: {name: string, whatsapp_url: string|null} | null`; bila tidak null → `payment.available = false`, `channels = []`. `whatsapp_url` = `wa.me/{mitra.phone normalisasi 62}?text=Halo, saya pelanggan {kode}...`. UI: ganti blok pembayaran dengan kartu "Pembayaran dilakukan tunai melalui {nama}" + tombol WhatsApp.
- `ChatBot::billingReply`: pelanggan ber-mitra → baris "💵 Pembayaran tunai melalui {nama mitra}: {wa.me url}" menggantikan link bayar; tombol "💳 Bayar sekarang" diganti "💬 Hubungi {nama}" (url wa.me) atau dihilangkan bila mitra tanpa phone.
- `DashboardWidgets::collection()` menambah `->whereDoesntHave('customer', fn ($q) => $q->whereNotNull('mitra_id'))` (atau join setara). `overdue()`/`upcoming()`: item menambah `'mitra' => ?string` (eager `customer.mitra:id,name`); summary count/total tetap termasuk pelanggan mitra. `finance()` otomatis ikut `ProfitLossReport`.

- [ ] **Step 1: Tes gagal**:
  - `test_isolir_page_hides_gateway_for_mitra_customer` (props `payment.available` false, `mitra.name` = nama).
  - `test_isolir_pay_endpoint_refuses_mitra_customer` (POST `/isolir/{kode}/pay` → error `invoice_number`, tak ada Payment dibuat).
  - `test_portal_dashboard_hides_gateway_for_mitra_customer`.
  - `test_chatbot_billing_reply_points_to_mitra_not_pay_link` (teks tidak memuat `/isolir/`, memuat `wa.me`).
  - `test_dashboard_collection_excludes_mitra_customers_but_overdue_lists_label_them`.
- [ ] **Step 2:** FAIL. **Step 3:** Implementasi. **Step 4:** Tes ini + `CustomerPortalTest`, `ChatBotTest`, `DashboardWidgetsTest` PASS; build FE.
- [ ] **Step 5:** Pint, commit "Mitra: halaman isolir, portal, bot, dan dashboard untuk pelanggan mitra".

### Task 8: Batalkan pembayaran tunai (Owner)

**Files:**
- Create: `app/Actions/Payment/VoidCashPayment.php`, `app/Http/Controllers/PaymentVoidController.php`, `resources/js/Components/VoidPaymentModal.tsx`, `tests/Feature/Mitra/VoidCashPaymentTest.php`
- Modify: `routes/web.php`, `resources/js/pages/Invoices/Index.tsx`, `app/Http/Controllers/InvoiceController.php` (props baris: `has_cash_payments: bool` via `withExists`)

**Interfaces — Produces:**
- `VoidCashPayment::handle(Payment $payment, User $owner, string $reason): void` — dalam transaksi + `lockForUpdate` (pola `ApplyPayment`): tolak (`ValidationException` key `payment`) bila bukan `Cash`/bukan `Paid`. Set status `Voided`; invoice `amount_paid -= amount` (min 0); status `amount_paid == 0 ? Unpaid : Partial`; `paid_at = null`. `activity('Pembayaran')->performedOn($invoice)->causedBy($owner)->withProperties([...,'reason'=>$reason])->log('Pembayaran tunai Rp … dibatalkan untuk INV…')`. Tidak mengisolir ulang.
- Routes (dalam grup admin, hanya Owner — `abort_unless($request->user()->hasRole('Owner'), 403)`): `GET /invoices/{invoice}/cash-payments` (name `invoices.cash-payments`, JSON list paid cash `{id, merchant_ref, amount, paid_at, received_by}`), `POST /payments/{payment}/void` (name `payments.void`, `reason` required string max:255).
- UI: di baris invoice dengan `has_cash_payments` dan user Owner, ikon-tombol "Batalkan pembayaran" (tooltip, gaya tombol ikon yang ada) → `VoidPaymentModal` memuat daftar via fetch, pilih pembayaran, isi alasan, konfirmasi merah.

- [ ] **Step 1: Tes gagal**:
  - `test_owner_voids_cash_payment_and_invoice_reopens` (Paid 100k → Unpaid, amount_paid 0, payment Voided, activity tercatat dengan reason).
  - `test_partial_void_leaves_invoice_partial` (dua pembayaran 50k, void satu → Partial 50k).
  - `test_admin_cannot_void` (403).
  - `test_gateway_payment_cannot_be_voided`.
  - `test_void_does_not_dispatch_isolation` (`Queue::fake()`, tidak ada job isolir).
- [ ] **Step 2:** FAIL. **Step 3:** Implementasi. **Step 4:** Tes PASS + `InvoiceDeletionTest`, `Audit` PASS; build FE.
- [ ] **Step 5:** Pint, commit "Pembayaran: Owner dapat membatalkan pembayaran tunai yang salah catat".

### Task 9: Verifikasi akhir

- [ ] **Step 1:** `php artisan test --compact` — seluruh suite. Ekspektasi: semua PASS kecuali `ExpenseControllerTest` yang sudah gagal sebelum fitur ini (catat apa adanya bila ada lainnya).
- [ ] **Step 2:** `vendor/bin/pint --dirty --format agent`; `npx tsc --noEmit`; `npm run build`.
- [ ] **Step 3:** Cek browser (Chrome bila tersedia, atau Playwright): login sebagai mitra uji → `/mitra` (HP 390px & desktop), catat tunai, tagihan akses terkunci; login Owner → form Pengguna/Pelanggan; `/isolir/{kode}` pelanggan mitra. Laporkan apa yang terverifikasi dan apa yang tidak.
- [ ] **Step 4:** Commit sisa build bila ada. Jangan push tanpa diminta. Catat langkah deploy VPS untuk Amon: `git pull`, `php artisan migrate`, `./deploy.sh`, `php artisan queue:restart`, reload php-fpm.
