import { router } from '@inertiajs/react';
import type L from 'leaflet';

import { formatDate, formatDateTime, formatRupiah } from '@/lib/utils';

type Summary = {
    customer_code: string;
    name: string;
    status: string;
    online: boolean | null;
    online_changed_at: string | null;
    pppoe_username: string | null;
    pppoe_address: string | null;
    whatsapp: string | null;
    address: string;
    package: { name: string; price: number } | null;
    router: string | null;
    odp: string | null;
    odp_port: number | null;
    ont: { serial_number: string | null; rx_power: number | null } | null;
    mitra: string | null;
    promise_to_pay_until: string | null;
    billing: { outstanding: number; count: number; oldest_due_date: string | null } | null;
};

// Popup Leaflet selalu berlatar putih (juga di mode gelap), jadi warna ditulis tetap.
const GREEN = '#059669';
const AMBER = '#d97706';
const RED = '#dc2626';
const GRAY = '#64748b';

/** Semua teks lewat textContent agar data pelanggan tidak pernah ditafsirkan sebagai HTML. */
function element<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, style = ''): HTMLElementTagNameMap[K] {
    const node = document.createElement(tag);
    node.textContent = text;
    node.style.cssText = style;

    return node;
}

function badge(text: string, color: string): HTMLElement {
    return element('span', text, `display:inline-block;border-radius:999px;padding:1px 8px;font-size:11px;font-weight:700;color:#fff;background:${color}`);
}

function rxColor(value: number): string {
    return value >= -25 ? GREEN : value >= -27 ? AMBER : RED;
}

function whatsappUrl(number: string): string {
    return `https://wa.me/${number.replace(/\D+/g, '').replace(/^0/, '62')}`;
}

function render(data: Summary): HTMLElement {
    const root = element('div', '', 'line-height:1.45');
    root.append(element('strong', data.name, 'display:block;font-size:14px'));
    root.append(element('div', data.customer_code, `color:${GRAY};font-size:11px`));

    const badges = element('div', '', 'display:flex;flex-wrap:wrap;gap:4px;margin:6px 0');
    badges.append(data.status === 'isolated' ? badge('Terisolir', RED) : badge('Aktif', GREEN));
    badges.append(data.online === null ? badge('Koneksi tidak diketahui', GRAY) : data.online ? badge('Online', GREEN) : badge('Offline', RED));
    root.append(badges);

    const table = element('table', '', 'border-collapse:collapse;width:100%;font-size:12px');
    const row = (label: string, value: string, color = '') => {
        const line = table.insertRow();
        line.append(element('td', label, `color:${GRAY};padding:1px 10px 1px 0;vertical-align:top;white-space:nowrap`));
        line.append(element('td', value, `vertical-align:top;word-break:break-word;${color ? `color:${color};font-weight:700` : ''}`));
    };

    if (data.billing) {
        if (data.billing.count === 0) {
            row('Tagihan', 'Tidak ada tunggakan', GREEN);
        } else {
            row('Tunggakan', `${formatRupiah(data.billing.outstanding)} (${data.billing.count} tagihan)`, RED);
            row('Jatuh tempo', formatDate(data.billing.oldest_due_date));
        }
    }

    if (data.promise_to_pay_until) {
        row('Janji bayar', `s.d. ${formatDate(data.promise_to_pay_until)}`, AMBER);
    }

    if (data.online !== null && data.online_changed_at) {
        row(data.online ? 'Online sejak' : 'Offline sejak', formatDateTime(data.online_changed_at));
    }

    row('Paket', data.package ? `${data.package.name} · ${formatRupiah(data.package.price)}` : '-');
    row('PPPoE', [data.pppoe_username, data.pppoe_address].filter(Boolean).join(' · ') || '-');
    row('ODP', data.odp ? `${data.odp}${data.odp_port ? ` · port ${data.odp_port}` : ''}` : '-');

    if (data.ont) {
        row('ONT', data.ont.serial_number ?? '-');

        if (data.ont.rx_power !== null) {
            row('Redaman', `${data.ont.rx_power.toFixed(2)} dBm`, rxColor(data.ont.rx_power));
        }
    }

    row('Router', data.router ?? '-');
    row('Alamat', data.address || '-');

    if (data.mitra) {
        row('Mitra', data.mitra);
    }

    root.append(table);

    const actions = element('div', '', 'display:flex;gap:12px;margin-top:8px;font-weight:700;font-size:12px');

    if (data.whatsapp) {
        const chat = element('a', `WhatsApp ${data.whatsapp}`);
        chat.href = whatsappUrl(data.whatsapp);
        chat.target = '_blank';
        chat.rel = 'noopener noreferrer';
        actions.append(chat);
    }

    const detail = element('a', 'Data pelanggan');
    detail.href = `/customers?search=${encodeURIComponent(data.customer_code)}`;
    detail.addEventListener('click', (event) => {
        event.preventDefault();
        router.visit(detail.getAttribute('href') as string);
    });
    actions.append(detail);
    root.append(actions);

    return root;
}

/** Ambil ringkasan terbaru lalu ganti isi popup; bila gagal, tampilkan pesan tanpa menghilangkan identitas pelanggan. */
export async function loadCustomerPopup(customer: { id: number; name: string; customer_code: string }, popup: L.Popup): Promise<void> {
    try {
        const response = await fetch(`/topology/customers/${customer.id}/summary`, { headers: { Accept: 'application/json' } });

        if (!response.ok) {
            throw new Error(String(response.status));
        }

        popup.setContent(render((await response.json()) as Summary));
    } catch {
        const failed = element('div', '');
        failed.append(element('strong', customer.name), element('div', customer.customer_code), element('div', 'Detail gagal dimuat. Tutup lalu klik lagi.', `color:${RED}`));
        popup.setContent(failed);
    }
}
