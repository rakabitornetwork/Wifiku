/** Lebar kertas struk dalam milimeter. */
export type PaperWidth = 58 | 80;

/** Karakter per baris dengan huruf bawaan printer (Font A). */
const COLUMNS: Record<PaperWidth, number> = { 58: 32, 80: 48 };

const ESC = 0x1b;
const GS = 0x1d;

/** Ukuran gambar QR yang dikirim, dalam titik; printer mencetaknya dua kali lebih besar (sekitar 28mm). */
const QR_DOTS = 112;
const MIN_QR_SCALE = 2;

/** Mode GS v 0 yang memperbesar gambar dua kali ke kedua arah. */
const DOUBLE_SIZE = 3;

/** Huruf bawaan printer hanya aman untuk ASCII; tanda baca khas web diganti padanannya. */
export function toAscii(text: string): string {
    return text
        .replace(/[\u00a0\u2007\u2009\u202f]/g, ' ')
        .replace(/[\u2010-\u2015\u2212]/g, '-')
        .replace(/[\u2018\u2019]/g, "'")
        .replace(/[\u201c\u201d]/g, '"')
        .replace(/[\u00b7\u2022]/g, '-')
        .replace(/\u2026/g, '...')
        .normalize('NFKD')
        .replace(/[^\n\x20-\x7e]/g, '');
}

/** Memecah teks per kata; kata yang lebih panjang dari satu baris dipotong. */
export function wrap(text: string, width: number): string[] {
    return toAscii(text)
        .split('\n')
        .flatMap((paragraph) => {
            const lines: string[] = [];
            let line = '';

            for (let word of paragraph.split(' ').filter(Boolean)) {
                if (line && line.length + 1 + word.length <= width) {
                    line += ` ${word}`;
                    continue;
                }

                if (line) {
                    lines.push(line);
                }

                while (word.length > width) {
                    lines.push(word.slice(0, width));
                    word = word.slice(width);
                }

                line = word;
            }

            return line ? [...lines, line] : lines;
        });
}

/** Penyusun perintah ESC/POS untuk satu struk. */
export class EscPos {
    readonly columns: number;
    private bytes: number[] = [ESC, 0x40];

    constructor(paper: PaperWidth) {
        this.columns = COLUMNS[paper];
    }

    align(position: 'left' | 'center'): this {
        this.bytes.push(ESC, 0x61, position === 'center' ? 1 : 0);

        return this;
    }

    text(value: string, { bold = false, wide = false, tall = false }: { bold?: boolean; wide?: boolean; tall?: boolean } = {}): this {
        this.bytes.push(ESC, 0x45, bold ? 1 : 0, GS, 0x21, (wide ? 0x10 : 0) | (tall ? 0x01 : 0));
        wrap(value, wide ? this.columns / 2 : this.columns).forEach((line) => this.line(line));
        this.bytes.push(ESC, 0x45, 0, GS, 0x21, 0);

        return this;
    }

    /** Label di kiri dan nilai rata kanan; bila tidak muat, nilai turun ke baris berikutnya. */
    row(label: string, value: string, options: { bold?: boolean; tall?: boolean } = {}): this {
        const left = toAscii(label);
        const right = toAscii(value);
        const gap = this.columns - left.length - right.length;

        if (gap >= 1) {
            return this.raw(left + ' '.repeat(gap) + right, options);
        }

        this.text(left, options);

        return this.raw(right.padStart(this.columns), options);
    }

    rule(): this {
        this.line('-'.repeat(this.columns));

        return this;
    }

    /**
     * QR dikirim sebagai gambar titik (GS v 0) karena banyak printer portabel tidak mengenal perintah QR bawaan.
     * Datanya sengaja kecil dan satu perintah saja: memori printer yang penuh membuat QR terpotong dan sisa struk hilang.
     */
    qr(modules: boolean[][]): this {
        const scale = Math.max(MIN_QR_SCALE, Math.floor(QR_DOTS / modules.length));
        const dots = modules.length * scale;
        const rowBytes = Math.ceil(dots / 8);

        this.bytes.push(GS, 0x76, 0x30, DOUBLE_SIZE, rowBytes, 0, dots & 0xff, dots >> 8);

        for (let y = 0; y < dots; y++) {
            const row = new Array<number>(rowBytes).fill(0);

            for (let x = 0; x < dots; x++) {
                if (modules[Math.floor(y / scale)][Math.floor(x / scale)]) {
                    row[x >> 3] |= 0x80 >> (x & 7);
                }
            }

            this.bytes.push(...row);
        }

        return this.feed(1);
    }

    feed(lines: number): this {
        this.bytes.push(ESC, 0x64, lines);

        return this;
    }

    toBytes(): number[] {
        return [...this.bytes];
    }

    /** Baris yang spasinya sudah diatur, tidak dipecah lagi. */
    private raw(value: string, { bold = false, tall = false }: { bold?: boolean; tall?: boolean }): this {
        this.bytes.push(ESC, 0x45, bold ? 1 : 0, GS, 0x21, tall ? 0x01 : 0);
        this.line(value);
        this.bytes.push(ESC, 0x45, 0, GS, 0x21, 0);

        return this;
    }

    private line(value: string): void {
        for (let index = 0; index < value.length; index++) {
            this.bytes.push(value.charCodeAt(index));
        }

        this.bytes.push(0x0a);
    }
}

/** Tautan Android yang menyerahkan perintah cetak ke aplikasi RawBT; bila belum terpasang, Chrome membuka Play Store. */
export function rawbtUrl(receipts: number[][]): string {
    const chunks: string[] = [];

    for (const receipt of receipts) {
        for (let start = 0; start < receipt.length; start += 4096) {
            chunks.push(String.fromCharCode(...receipt.slice(start, start + 4096)));
        }
    }

    return `intent:base64,${btoa(chunks.join(''))}#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;end;`;
}
