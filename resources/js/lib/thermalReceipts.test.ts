import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QRCodeSVG } from 'qrcode.react';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { EscPos, rawbtUrl, toAscii, wrap } from './escpos.ts';
import { modulesFromPath } from './qrPath.ts';
import { invoiceReceipt, type InvoiceReceipt, testReceipt, voucherReceipt } from './thermalReceipts.ts';

const encoded: string[] = [];

function encodeQr(value: string): boolean[][] {
    encoded.push(value);
    const svg = renderToStaticMarkup(createElement(QRCodeSVG, { value, level: 'M' }));

    return modulesFromPath(Number(/viewBox="0 0 (\d+)/.exec(svg)?.[1]), [...svg.matchAll(/ d="([^"]+)"/g)][1][1]);
}

/** Teks yang tercetak: perintah printer dibuang, tersisa baris-baris struk. */
function printed(bytes: number[]): string[] {
    let text = '';

    for (let i = 0; i < bytes.length; i++) {
        if (bytes[i] === 0x1b) {
            i += bytes[i + 1] === 0x40 ? 1 : 2;
        } else if (bytes[i] === 0x1d && bytes[i + 1] === 0x76) {
            i += 7 + bytes[i + 4] * bytes[i + 6];
        } else if (bytes[i] === 0x1d) {
            i += 2;
        } else {
            text += String.fromCharCode(bytes[i]);
        }
    }

    return text.split('\n').slice(0, -1);
}

const company = { name: 'Usaha Contoh', address: 'Jl. Contoh No. 1', whatsapp: '0800', bank_accounts: [{ bank: 'BANK', number: '12345', holder: 'Contoh' }] };

const doc = (overrides: Partial<InvoiceReceipt['invoice']> = {}): InvoiceReceipt => ({
    invoice: {
        invoice_number: 'INV-1',
        period_start: '2027-01-01',
        period_end: '2027-01-31',
        issue_date: '2027-01-01',
        due_date: '2027-01-10',
        subtotal: 150000,
        discount: 0,
        tax: 0,
        total: 150000,
        amount_paid: 50000,
        status: 'partial',
        notes: null,
        items: [{ description: 'Paket internet rumah dengan nama yang sangat panjang', quantity: 1, unit_price: 150000, amount: 150000 }],
        payments: [{ method: 'gateway', amount: 50000, paid_at: '2027-01-02' }],
        ...overrides,
    },
    billTo: { name: 'Pelanggan', code: 'C-1', package: '10 Mbps' },
    payUrl: 'https://example.test/bayar',
});

test('tanda baca khas web diganti ASCII', () => {
    assert.equal(toAscii('Rp\u00a01.000 – é · “a”'), 'Rp 1.000 - e - "a"');
});

test('teks dipecah per kata dan kata panjang dipotong', () => {
    assert.deepEqual(wrap('satu dua tiga', 8), ['satu dua', 'tiga']);
    assert.deepEqual(wrap('abcdefghij', 4), ['abcd', 'efgh', 'ij']);
});

test('nilai yang tidak muat turun ke baris berikutnya dan tetap rata kanan', () => {
    const lines = printed(new EscPos(58).row('Label yang panjang sekali', 'Rp 1.000.000').toBytes());
    assert.deepEqual(lines, ['Label yang panjang sekali', 'Rp 1.000.000'.padStart(32)]);
});

test('tidak ada baris struk yang melebihi lebar kertas', () => {
    for (const [paper, columns] of [[58, 32], [80, 48]] as const) {
        for (const line of [...printed(invoiceReceipt(doc(), company, paper, encodeQr)), ...printed(testReceipt(paper, encodeQr))]) {
            assert.ok(line.length <= columns, line);
        }
    }
});

test('invoice terbuka memuat sisa, rekening, dan QR bayar', () => {
    const bytes = invoiceReceipt(doc(), company, 58, encodeQr);
    const lines = printed(bytes);
    assert.ok(lines.includes('Sisa' + 'Rp 100.000'.padStart(28)));
    assert.ok(lines.includes('BANK 12345'));
    assert.equal(encoded.at(-1), 'https://example.test/bayar');
});

test('invoice lunas tidak memuat sisa, rekening, maupun QR bayar', () => {
    encoded.length = 0;
    const bytes = invoiceReceipt(doc({ status: 'paid', amount_paid: 150000 }), company, 58, encodeQr);
    const lines = printed(bytes);
    assert.ok(lines.includes('LUNAS'));
    assert.ok(!lines.some((line) => line.startsWith('Sisa') || line.startsWith('BANK')));
    assert.equal(encoded.length, 0);
});

test('voucher memuat kode dan QR login', () => {
    const bytes = voucherReceipt(
        { company: 'Usaha', profile: { name: 'Harian', price: 5000, validity_minutes: 1440 }, code: 'ABC123', qr: 'http://login.test/?u=ABC123', contact: { label: 'Agen', name: null, phone: null } },
        58,
        encodeQr,
    );
    assert.ok(printed(bytes).includes('ABC123'));
    assert.ok(printed(bytes).includes('Rp 5.000 - 1 hari'));
    assert.equal(encoded.at(-1), 'http://login.test/?u=ABC123');
});

test('gambar QR yang dikirim ke printer sama persis dengan pola QR', () => {
    for (const value of ['pendek', `https://example.test/${'a'.repeat(200)}`]) {
        const modules = encodeQr(value);
        const bytes = new EscPos(58).qr(modules).toBytes();
        const [mode, width, height] = [bytes[5], bytes[6], bytes[8]];
        const rows = Array.from({ length: height }, (_, y) => bytes.slice(10 + y * width, 10 + (y + 1) * width));
        const scale = height / modules.length;

        assert.equal(mode, 3);
        assert.ok(Number.isInteger(scale) && scale >= 2);
        assert.ok(width * 8 * 2 <= 384, 'muat di kertas 58mm');
        assert.ok(bytes.length < 4096, 'muat di memori printer kecil');
        assert.equal(bytes.length, 10 + width * height + 3);
        rows.forEach((row, y) => modules[0].forEach((_, x) => assert.equal(Boolean(row[(x * scale) >> 3] & (0x80 >> ((x * scale) & 7))), modules[Math.floor(y / scale)][x])));
    }
});

test('tautan RawBT membawa semua struk utuh', () => {
    const receipts = [new Array(5000).fill(65), [66, 10, 255]];
    const match = /^intent:base64,([A-Za-z0-9+/=]+)#Intent;scheme=rawbt;package=ru\.a402d\.rawbtprinter;end;$/.exec(rawbtUrl(receipts));
    assert.ok(match);
    assert.deepEqual([...Buffer.from(match[1], 'base64')], receipts.flat());
});
