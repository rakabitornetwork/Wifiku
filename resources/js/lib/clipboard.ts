/** Menampilkan toast dari sisi klien lewat Toaster (tanpa perlu respons server). */
export function showToast(type: 'success' | 'error', message: string): void {
    window.dispatchEvent(new CustomEvent('app:toast', { detail: { type, message } }));
}

/**
 * Menyalin teks ke clipboard dan memberi tahu hasilnya. Memakai Clipboard API bila tersedia (hanya di HTTPS atau
 * localhost) dan beralih ke salinan lewat textarea tersembunyi di tempat lain, sehingga tombol salin tidak diam saja.
 */
export async function copyText(text: string, label = 'Teks'): Promise<boolean> {
    let copied = false;

    try {
        if (navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            copied = true;
        }
    } catch {
        copied = false;
    }

    if (!copied) {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
        document.body.appendChild(area);
        area.select();

        try {
            copied = document.execCommand('copy');
        } catch {
            copied = false;
        }

        area.remove();
    }

    if (copied) {
        showToast('success', `${label} tersalin ke clipboard.`);
    } else {
        showToast('error', `Gagal menyalin ${label.toLowerCase()}. Blok teksnya lalu salin manual (Ctrl+C).`);
    }

    return copied;
}
