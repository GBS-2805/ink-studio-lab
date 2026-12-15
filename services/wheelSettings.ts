/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
export type WheelPalette = 'goo' | 'heat' | 'frost';

export interface WheelSettings {
  palette: WheelPalette;
  magneticDock: boolean;
  flingInertia: boolean;
  fadeUnused: boolean;
  showIcons: boolean;
  wheelSize: number; // 0.7 .. 1.3 multiplier
  cornerDistance: number; // px inset from the screen corner, 2 .. 24
}

export const DEFAULT_WHEEL_SETTINGS: WheelSettings = {
  palette: 'goo',
  magneticDock: true,
  flingInertia: true,
  fadeUnused: true,
  showIcons: true,
  wheelSize: 1.0,
  cornerDistance: 4,
};

const KEY = 'ink-studio-wheel-settings-v1';
let cached: WheelSettings | null = null;
const listeners = new Set<() => void>();

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function loadWheelSettings(): WheelSettings {
  if (cached) return cached;
  cached = { ...DEFAULT_WHEEL_SETTINGS };
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (parsed.palette === 'heat' || parsed.palette === 'frost' || parsed.palette === 'goo') cached.palette = parsed.palette;
        (['magneticDock', 'flingInertia', 'fadeUnused', 'showIcons'] as const).forEach((k) => {
          if (typeof parsed[k] === 'boolean') cached[k] = parsed[k];
        });
        if (typeof parsed.wheelSize === 'number' && isFinite(parsed.wheelSize)) {
          cached.wheelSize = clamp(parsed.wheelSize, 0.7, 1.3);
        }
        if (typeof parsed.cornerDistance === 'number' && isFinite(parsed.cornerDistance)) {
          cached.cornerDistance = clamp(Math.round(parsed.cornerDistance), 2, 24);
        }
      }
    }
  } catch {
    /* keep defaults */
  }
  return cached;
}

export function saveWheelSettings(patch: Partial<WheelSettings>): WheelSettings {
  const cur = loadWheelSettings();
  cached = { ...cur, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(cached));
  } catch {
    /* ignore */
  }
  applyAccentVars();
  listeners.forEach((l) => l());
  return cached;
}

export function subscribeWheelSettings(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export interface WheelAccents { track: string; dot: string; handle: string }
export const WHEEL_ACCENTS: Record<WheelPalette, WheelAccents> = {
  goo: {
    track: 'rgba(242, 166, 200, 0.55)',
    dot: '#C9A6E8',
    handle: 'linear-gradient(90deg, #F2A6C8 0%, #C9A6E8 100%)',
  },
  heat: {
    track: 'rgba(255, 50, 60, 0.5)',
    dot: '#78D7FF',
    handle: 'linear-gradient(90deg, #FF323C 0%, #FF9628 34%, #FFE464 52%, #78D7FF 100%)',
  },
  frost: {
    track: 'rgba(236, 224, 205, 0.55)',
    dot: '#E4D3BC',
    handle: 'linear-gradient(135deg, #EFE5D2 0%, #E2D3BB 100%)',
  },
};

/** Chrome accents across the editor follow the chosen wheel theme via CSS vars. */
export function applyAccentVars(): void {
  if (typeof document === 'undefined') return;
  try {
    const acc = WHEEL_ACCENTS[loadWheelSettings().palette];
    document.documentElement.style.setProperty('--wheel-accent', acc.dot);
    document.documentElement.style.setProperty('--wheel-accent-soft', acc.track);
  } catch {
    /* non-DOM env */
  }
}
applyAccentVars();
