<?php

namespace App\Enums;

/**
 * Kapan pelanggan membayar relatif terhadap pemakaian: di akhir periode (pascabayar) atau di muka (prabayar).
 */
enum BillingMode: string
{
    case Postpaid = 'postpaid';
    case Prepaid = 'prepaid';
}
