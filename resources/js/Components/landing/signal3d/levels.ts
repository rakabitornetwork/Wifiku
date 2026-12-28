import type { Level } from './signal';

/** Tingkat sinyal dibedakan dengan warna dan ukuran petak, supaya tetap terbaca oleh yang buta warna. */
export const LEVELS: { level: Level; label: string; color: string; size: number }[] = [
    { level: 'strong', label: 'Kuat', color: '#10b981', size: 0.46 },
    { level: 'medium', label: 'Sedang', color: '#f59e0b', size: 0.34 },
    { level: 'weak', label: 'Lemah', color: '#ef4444', size: 0.2 },
];

export const levelStyle = (level: Level) => LEVELS.find((item) => item.level === level) ?? LEVELS[0];
