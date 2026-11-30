<?php

namespace App\Http\Controllers\Mitra;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class MitraAccountController extends Controller
{
    /**
     * Akun mitra yang sedang login: data singkat dan formulir ganti password. Tetap bisa dibuka saat masa akses habis.
     * Penggantian password memakai ProfileController@updatePassword (validasi & pengakhiran sesi yang sama dengan panel admin).
     */
    public function edit(Request $request): Response
    {
        $mitra = $request->user();

        return Inertia::render('Mitra/Account', [
            'account' => $mitra->only(['name', 'email', 'phone']),
        ]);
    }
}
