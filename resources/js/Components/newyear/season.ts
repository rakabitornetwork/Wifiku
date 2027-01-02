/** Suasana tahun baru tampil 31 Desember sampai 10 Januari (WIB), lalu hilang sendiri dan kembali tahun berikutnya. */
const LAST_DAY_OF_JANUARY = 10;
const WIB_OFFSET_MS = 7 * 3600 * 1000;

/** Tahun yang sedang dirayakan, atau null di luar musimnya. */
export function newYearSeason(now: Date = new Date()): number | null {
    const wib = new Date(now.getTime() + WIB_OFFSET_MS);
    const month = wib.getUTCMonth();
    const day = wib.getUTCDate();

    if (month === 11 && day === 31) {
        return wib.getUTCFullYear() + 1;
    }

    return month === 0 && day <= LAST_DAY_OF_JANUARY ? wib.getUTCFullYear() : null;
}
