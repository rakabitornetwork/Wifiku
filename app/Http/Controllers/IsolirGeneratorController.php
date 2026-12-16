<?php

namespace App\Http\Controllers;

use App\Services\Settings\SettingService;
use App\Support\CompanyBranding;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class IsolirGeneratorController extends Controller
{
    /**
     * Generator file HTML isolir mandiri (diunggah ke subdomain statis). Seluruh perakitan HTML terjadi di browser;
     * server hanya menyuplai nilai awal dari pengaturan perusahaan dan isolir.
     */
    public function index(Request $request, SettingService $settings): Response
    {
        $branding = CompanyBranding::data($settings);

        return Inertia::render('IsolirGenerator/Index', [
            'defaults' => [
                'company' => $branding['name'],
                'logoUrl' => $branding['logo'],
                'title' => (string) $settings->get('isolir', 'title', 'Layanan Internet Anda Sedang Diisolir'),
                'message' => (string) $settings->get('isolir', 'message', ''),
                'whatsapp' => preg_replace('/\D+/', '', (string) $settings->get('company', 'cs_whatsapp')),
                'payBaseUrl' => $request->getSchemeAndHttpHost().'/isolir',
                'hostDomain' => 'isolir.teslatech.my.id',
            ],
        ]);
    }
}
