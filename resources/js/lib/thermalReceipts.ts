import { EscPos, type PaperWidth } from './escpos.ts';
import { formatDate, formatDuration, formatRupiah } from './utils.ts';

export type InvoiceStatus = 'unpaid' | 'partial' | 'paid' | 'cancelled';

export const invoiceStatusLabels: Record<InvoiceStatus, string> = {
    paid: 'LUNAS',
    partial: 'DIBAYAR SEBAGIAN',
    unpaid: 'BELUM LUNAS',
    cancelled: 'DIBATALKAN',
};

export const receiptMethodLabels: Record<string, string> = { cash: 'Tunai', gateway: 'Payment Gateway', transfer: 'Transfer' };

export type InvoiceReceipt = {
    invoice: {
        invoice_number: string;
        period_start: string;
        period_end: string;
        issue_date: string;
        due_date: string;
        subtotal: number;
        discount: number;
        tax: number;
        total: number;
        amount_paid: number;
        status: InvoiceStatus;
        notes: string | null;
        items: { description: string; quantity: number; unit_price: number; amount: number }[];
        payments: { method: string; amount: number; paid_at: string | null }[];
    };
    billTo: { name: string; code: string | null; package: string | null };
    payUrl: string | null;
};

export type ReceiptCompany = {
    name: string;
    address: string | null;
    whatsapp: string | null;
    bank_accounts: { bank: string; number: string; holder: string | null }[];
};

export type VoucherReceipt = {
    company: string;
    profile: { name: string; price: number; validity_minutes: number };
    code: string;
    qr: string;
    contact: { label: string; name: string | null; phone: string | null };
};

/** Pembuat pola QR; disuntikkan karena versi browser membutuhkan DOM. */
export type QrEncoder = (value: string) => boolean[][];

/** Jarak kosong agar struk bisa disobek di mulut printer. */
const TEAR_LINES = 3;

/** Isi dan urutannya mengikuti struk invoice di halaman cetak (`ThermalInvoice`). */
export function invoiceReceipt({ invoice, billTo, payUrl }: InvoiceReceipt, company: ReceiptCompany, paper: PaperWidth, encodeQr: QrEncoder): number[] {
    const open = invoice.status === 'unpaid' || invoice.status === 'partial';
    const printer = new EscPos(paper).align('center').text(company.name, { bold: true, tall: true });

    if (company.address) {
        printer.text(company.address);
    }

    if (company.whatsapp) {
        printer.text(`WA ${company.whatsapp}`);
    }

    printer.rule().text(invoice.invoice_number, { bold: true }).text(invoiceStatusLabels[invoice.status], { bold: true, tall: true }).rule();
    printer.align('left').text(billTo.name, { bold: true });

    if (billTo.code) {
        printer.text(`ID ${billTo.code}`);
    }

    if (billTo.package) {
        printer.text(billTo.package);
    }

    printer.row('Terbit', formatDate(invoice.issue_date)).row('Jatuh tempo', formatDate(invoice.due_date), { bold: true });
    printer.text(`Periode ${formatDate(invoice.period_start)} - ${formatDate(invoice.period_end)}`).rule();

    for (const item of invoice.items) {
        printer.text(item.description).row(`${item.quantity} x ${formatRupiah(item.unit_price)}`, formatRupiah(item.amount));
    }

    printer.rule();

    if (invoice.discount > 0 || invoice.tax > 0) {
        printer.row('Subtotal', formatRupiah(invoice.subtotal));
    }

    if (invoice.discount > 0) {
        printer.row('Diskon', `- ${formatRupiah(invoice.discount)}`);
    }

    if (invoice.tax > 0) {
        printer.row('Pajak', formatRupiah(invoice.tax));
    }

    printer.row('Total', formatRupiah(invoice.total), { bold: true });

    if (invoice.amount_paid > 0) {
        printer.row('Dibayar', formatRupiah(invoice.amount_paid));
    }

    if (open) {
        printer.row('Sisa', formatRupiah(Math.max(0, invoice.total - invoice.amount_paid)), { bold: true, tall: true });
    }

    if (invoice.payments.length > 0) {
        printer.rule();

        for (const payment of invoice.payments) {
            printer.row(`${formatDate(payment.paid_at)} ${receiptMethodLabels[payment.method] ?? payment.method}`, formatRupiah(payment.amount));
        }
    }

    if (invoice.notes) {
        printer.rule().text(invoice.notes);
    }

    if (open && company.bank_accounts.length > 0) {
        printer.rule().text('Transfer bank', { bold: true });

        for (const account of company.bank_accounts) {
            printer.text(`${account.bank} ${account.number}`, { bold: true });

            if (account.holder) {
                printer.text(`a.n. ${account.holder}`);
            }
        }
    }

    printer.align('center');

    if (open && payUrl) {
        printer.rule().qr(encodeQr(payUrl)).text('Scan untuk bayar online (QRIS / VA)');
    }

    return printer.rule().text('Terima kasih atas kepercayaan Anda.').feed(TEAR_LINES).toBytes();
}

export function voucherReceipt({ company, profile, code, qr, contact }: VoucherReceipt, paper: PaperWidth, encodeQr: QrEncoder): number[] {
    const printer = new EscPos(paper).align('center').text(company, { bold: true }).text(profile.name).qr(encodeQr(qr));

    printer.text(code, { bold: true, tall: true, wide: code.length <= printer.columns / 2 });
    printer.text(`${formatRupiah(profile.price)} - ${formatDuration(profile.validity_minutes)}`).text('Scan QR atau masukkan kode');

    if (contact.name || contact.phone) {
        printer.rule().text(`${contact.label} ${contact.name ?? ''}`);

        if (contact.phone) {
            printer.text(contact.phone, { bold: true });
        }
    }

    return printer.feed(TEAR_LINES).toBytes();
}

/** Struk uji: lebar kertas benar bila baris angka pas satu baris, dan QR harus bisa dipindai. */
export function testReceipt(paper: PaperWidth, encodeQr: QrEncoder): number[] {
    const printer = new EscPos(paper).align('center').text('TES CETAK', { bold: true, tall: true, wide: true }).text(`Kertas ${paper}mm`);
    const ruler = '1234567890'.repeat(5).slice(0, printer.columns);

    return printer.align('left').rule().text(ruler).row('Kiri', 'Kanan').rule().align('center').qr(encodeQr('TES CETAK BERHASIL')).text('Pindai QR di atas').feed(TEAR_LINES).toBytes();
}
