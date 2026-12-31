/** Mengubah path SVG dari qrcode.react (deretan `Mx y hN v1`) menjadi kisi kotak gelap/terang. */
export function modulesFromPath(size: number, path: string): boolean[][] {
    const modules = Array.from({ length: size }, () => new Array<boolean>(size).fill(false));

    for (const [, x, y, width] of path.matchAll(/M(\d+)[ ,](\d+) ?h(\d+)/g)) {
        modules[Number(y)].fill(true, Number(x), Number(x) + Number(width));
    }

    return modules;
}
