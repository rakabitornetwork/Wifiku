import { QRCodeSVG } from 'qrcode.react';
import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';

import { modulesFromPath } from './qrPath.ts';

/** Pola kotak QR, diambil dari komponen yang sama dengan QR di layar. */
export function qrModules(value: string): boolean[][] {
    const host = document.createElement('div');
    const root = createRoot(host);
    flushSync(() => root.render(createElement(QRCodeSVG, { value, level: 'M' })));

    const size = host.querySelector('svg')?.viewBox.baseVal.width ?? 0;
    const path = host.querySelectorAll('path')[1]?.getAttribute('d') ?? '';
    root.unmount();

    return modulesFromPath(size, path);
}
