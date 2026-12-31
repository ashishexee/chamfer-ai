export interface AccentOption {
  id: string;
  name: string;
  key: string;
  keyBg: string;
}

/** Apple Music / BitChord key colours. Pink is Chamfer's default. */
export const ACCENTS: AccentOption[] = [
  { id: 'pink', name: 'Pink', key: '#FA586A', keyBg: '#FA233B' },
  { id: 'red', name: 'Red', key: '#FF453A', keyBg: '#D70015' },
  { id: 'orange', name: 'Orange', key: '#FF9F0A', keyBg: '#C93400' },
  { id: 'green', name: 'Green', key: '#30D158', keyBg: '#1E8E3E' },
  { id: 'blue', name: 'Blue', key: '#4DA3FF', keyBg: '#0060DF' },
  { id: 'purple', name: 'Purple', key: '#BF5AF2', keyBg: '#8944AB' },
];

const ACCENT_KEY = 'chamfer.accent';
const MOTION_KEY = 'chamfer.reduceMotion';

export function hexToRgbTriplet(hex: string): string {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

export function getStoredAccentId(): string {
  try {
    return localStorage.getItem(ACCENT_KEY) || 'pink';
  } catch {
    return 'pink';
  }
}

export function applyAccent(id: string): void {
  const accent = ACCENTS.find((a) => a.id === id) ?? ACCENTS[0];
  const root = document.documentElement;
  root.style.setProperty('--key-rgb', hexToRgbTriplet(accent.key));
  root.style.setProperty('--key-bg-rgb', hexToRgbTriplet(accent.keyBg));
  root.style.setProperty('--keyColor', accent.key);
  root.style.setProperty('--keyColorBG', accent.keyBg);
  try {
    localStorage.setItem(ACCENT_KEY, accent.id);
  } catch {
    // ignore storage errors
  }
}

export function loadReduceMotion(): boolean {
  try {
    return localStorage.getItem(MOTION_KEY) === '1';
  } catch {
    return false;
  }
}

export function applyReduceMotion(on: boolean): void {
  document.documentElement.classList.toggle('reduce-motion', on);
  try {
    localStorage.setItem(MOTION_KEY, on ? '1' : '0');
  } catch {
    // ignore
  }
}

export function initPreferences(): void {
  if (typeof document === 'undefined') return;
  applyAccent(getStoredAccentId());
  applyReduceMotion(loadReduceMotion());
}
