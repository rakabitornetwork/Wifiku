<?php

namespace App\Http\Controllers\Mitra;

use App\Http\Controllers\Controller;
use Inertia\Inertia;
use Inertia\Response;

class MitraCustomerController extends Controller
{
    public function index(): Response
    {
        return Inertia::render('Mitra/Customers');
    }
}
