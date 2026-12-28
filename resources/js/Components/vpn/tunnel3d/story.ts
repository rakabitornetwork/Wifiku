export const SERVICES = ['Winbox', 'API', 'SSH', 'Web'] as const;

export type Moment = {
    /** Cahaya penyambung dari router (0) ke server (1); null setelah tersambung. */
    connect: number | null;
    /** Bagian terowongan yang sudah menyala, dihitung dari server. */
    glow: number;
    /** `progress` 0..1 menjauhi laptop di ruas itu, juga saat paket balasan kembali. */
    packet: { leg: 'open' | 'tunnel'; progress: number; reply: boolean } | null;
    /** Layanan (indeks SERVICES) yang dibawa paket ini. */
    service: number | null;
};

const CONNECT_SECONDS = 1.2;
const LIT_SECONDS = 2;
const PACKET_SECONDS = 3.2;
const TRAVEL_SECONDS = 1.4;
const REPLY_SECONDS = 1.7;
/** Bagian perjalanan yang ditempuh sebelum masuk terowongan. */
export const OPEN_SHARE = 0.35;

/** Tersambung dan diam: untuk gambar diam dan perangkat lambat. */
export const SETTLED: Moment = { connect: null, glow: 1, packet: null, service: null };

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));

/** Keadaan cerita pada detik ke-`elapsed`: router menyambung keluar, terowongan menyala, lalu paket bolak-balik. */
export function momentAt(elapsed: number): Moment {
    if (elapsed < CONNECT_SECONDS) {
        return { connect: elapsed / CONNECT_SECONDS, glow: 0, packet: null, service: null };
    }

    if (elapsed < LIT_SECONDS) {
        return { connect: null, glow: (elapsed - CONNECT_SECONDS) / (LIT_SECONDS - CONNECT_SECONDS), packet: null, service: null };
    }

    const sinceLit = elapsed - LIT_SECONDS;
    const time = sinceLit % PACKET_SECONDS;
    const reply = time >= REPLY_SECONDS;
    const travelled = clamp01((reply ? time - REPLY_SECONDS : time) / TRAVEL_SECONDS);
    const position = reply ? 1 - travelled : travelled;
    const isOpen = position < OPEN_SHARE;

    return {
        connect: null,
        glow: 1,
        packet: { leg: isOpen ? 'open' : 'tunnel', progress: isOpen ? position / OPEN_SHARE : (position - OPEN_SHARE) / (1 - OPEN_SHARE), reply },
        service: Math.floor(sinceLit / PACKET_SECONDS) % SERVICES.length,
    };
}

export function protocolLabel(protocols: string[]): string {
    return protocols.length > 0 ? protocols.join(' & ') : 'VPN Tunnel';
}
