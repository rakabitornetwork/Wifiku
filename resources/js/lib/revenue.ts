/** Sumber pendapatan beserta warnanya, dipakai bersama oleh Laba Rugi, cetakan, dan grafik Dashboard. */
export const revenueSources = [
    { key: 'pppoe', label: 'PPPoE', color: '#0ea5e9' },
    { key: 'vouchers', label: 'Voucher', color: '#8b5cf6' },
    { key: 'vpn', label: 'VPN Tunnel', color: '#10b981' },
    { key: 'mitra_fee', label: 'Biaya akses mitra', color: '#94a3b8' },
] as const;

export type RevenueKey = (typeof revenueSources)[number]['key'];

export type RevenueBySource = Record<RevenueKey, number>;
