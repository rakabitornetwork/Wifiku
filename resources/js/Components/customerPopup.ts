import { router } from '@inertiajs/react';
import {
    Activity, Cable, CalendarClock, CircleCheck, CircleHelp, Clock, Handshake, HardDrive, KeyRound, Lock, type LucideIcon,
    MapPin, MessageCircle, Package, ReceiptText, Server, UserRound, Users, Wifi, WifiOff,
} from 'lucide-react';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';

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

/** Popup dibuat dari node DOM, jadi ikon React dirender sekali lalu SVG-nya disalin. */
function icon(component: LucideIcon): Node {
    const host = document.createElement('span');
    const root = createRoot(host);
    flushSync(() => root.render(createElement(component, { size: 13, 'aria-hidden': true, style: { flexShrink: 0 } })));
    const svg = (host.firstChild as Node).cloneNode(true);
    root.unmount();

    return svg;
}

/** Ikon diikuti teks, sejajar di tengah. */
function withIcon<K extends keyof HTMLElementTagNameMap>(tag: K, component: LucideIcon, text: string, style = ''): HTMLElementTagNameMap[K] {
    const node = element(tag, '', `display:inline-flex;align-items:center;gap:5px;${style}`);
    node.append(icon(component), text);

    return node;
}

function badge(component: LucideIcon, text: string, color: string): HTMLElement {
    return withIcon('span', component, text, `border-radius:999px;padding:1px 8px;font-size:11px;font-weight:700;color:#fff;background:${color}`);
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
    badges.append(data.status === 'isolated' ? badge(Lock, 'Terisolir', RED) : badge(CircleCheck, 'Aktif', GREEN));
    badges.append(data.online === null ? badge(CircleHelp, 'Koneksi tidak diketahui', GRAY) : data.online ? badge(Wifi, 'Online', GREEN) : badge(WifiOff, 'Offline', RED));
    root.append(badges);

    const table = element('table', '', 'border-collapse:collapse;width:100%;font-size:12px');
    const row = (component: LucideIcon, label: string, value: string, color = '') => {
        const line = table.insertRow();
        const head = element('td', '', `color:${GRAY};padding:1px 10px 1px 0;vertical-align:top;white-space:nowrap`);
        head.append(withIcon('span', component, label));
        line.append(head);
        line.append(element('td', value, `vertical-align:top;word-break:break-word;${color ? `color:${color};font-weight:700` : ''}`));
    };

    if (data.billing) {
        if (data.billing.count === 0) {
            row(CircleCheck, 'Tagihan', 'Tidak ada tunggakan', GREEN);
        } else {
            row(ReceiptText, 'Tunggakan', `${formatRupiah(data.billing.outstanding)} (${data.billing.count} tagihan)`, RED);
            row(CalendarClock, 'Jatuh tempo', formatDate(data.billing.oldest_due_date));
        }
    }

    if (data.promise_to_pay_until) {
        row(Handshake, 'Janji bayar', `s.d. ${formatDate(data.promise_to_pay_until)}`, AMBER);
    }

    if (data.online !== null && data.online_changed_at) {
        row(Clock, data.online ? 'Online sejak' : 'Offline sejak', formatDateTime(data.online_changed_at));
    }

    row(Package, 'Paket', data.package ? `${data.package.name} · ${formatRupiah(data.package.price)}` : '-');
    row(KeyRound, 'PPPoE', [data.pppoe_username, data.pppoe_address].filter(Boolean).join(' · ') || '-');
    row(Cable, 'ODP', data.odp ? `${data.odp}${data.odp_port ? ` · port ${data.odp_port}` : ''}` : '-');

    if (data.ont) {
        row(HardDrive, 'ONT', data.ont.serial_number ?? '-');

        if (data.ont.rx_power !== null) {
            row(Activity, 'Redaman', `${data.ont.rx_power.toFixed(2)} dBm`, rxColor(data.ont.rx_power));
        }
    }

    row(Server, 'Router', data.router ?? '-');
    row(MapPin, 'Alamat', data.address || '-');

    if (data.mitra) {
        row(Users, 'Mitra', data.mitra);
    }

    root.append(table);

    const actions = element('div', '', 'display:flex;gap:12px;margin-top:8px;font-weight:700;font-size:12px');

    if (data.whatsapp) {
        const chat = withIcon('a', MessageCircle, `WhatsApp ${data.whatsapp}`);
        chat.href = whatsappUrl(data.whatsapp);
        chat.target = '_blank';
        chat.rel = 'noopener noreferrer';
        actions.append(chat);
    }

    const detail = withIcon('a', UserRound, 'Data pelanggan');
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
export async function loadCustomerPopup(customer: { id: number; name: string; customer_code: string }, popup: { setContent(content: HTMLElement): unknown }): Promise<void> {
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
