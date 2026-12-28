import type { HouseState } from './layout';

export const HOUSE_STATES: { state: HouseState; label: string; color: string }[] = [
    { state: 'online', label: 'Online', color: '#10b981' },
    { state: 'offline', label: 'Offline', color: '#1f2937' },
    { state: 'isolated', label: 'Terisolir', color: '#ef4444' },
    { state: 'unknown', label: 'Tidak diketahui', color: '#a8b3c4' },
];

export const stateLabel = (state: HouseState) => HOUSE_STATES.find((item) => item.state === state)?.label ?? '';
export const stateColor = (state: HouseState) => HOUSE_STATES.find((item) => item.state === state)?.color ?? '#a8b3c4';
