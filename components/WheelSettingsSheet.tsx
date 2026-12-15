/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React from 'react';
import { loadWheelSettings, saveWheelSettings, WheelPalette, WheelSettings } from '../services/wheelSettings';

interface WheelSettingsSheetProps {
  open: boolean;
  onClose: () => void;
  theme: 'dark' | 'light';
}

const ACC = '#EB631B';

const THEME = {
  dark: { sheet: '#222227', card: '#37373C', ink: '#F4EFE6', sub: '#8A8494', label: '#A8A8B2', off: '#3A3A42', border: '#3F3F46', grab: '#4A4A50', close: '#8A8494' },
  light: { sheet: '#FDFCFB', card: '#FFFFFF', ink: '#3B1F4A', sub: '#8A8494', label: '#8A8494', off: '#D9D4DE', border: '#E4E0E8', grab: '#D8D4DC', close: '#B9B3C0' },
};

const orbGooStyle: React.CSSProperties = {
  background:
    'radial-gradient(circle at 50% 46%, #FFC4D2 0%, #F4A0C8 42%, #C9A6E8 70%, rgba(228,210,240,0) 100%)',
};

const orbHeatStyle: React.CSSProperties = {
  background:
    'radial-gradient(circle at 44% 47%, #FFF476 0%, #FF9838 16%, #E85C4A 32%, #9A4A6E 48%, #3E4450 64%, rgba(62,68,80,0) 76%)',
};

const orbFrostStyle: React.CSSProperties = {
  background:
    'radial-gradient(circle at 32% 28%, #FBF6EA 0%, #EFE5D2 42%, #E2D3BB 74%)',
};

export const WheelSettingsSheet: React.FC<WheelSettingsSheetProps> = ({ open, onClose, theme }) => {
  const [ws, setWs] = React.useState<WheelSettings>(() => loadWheelSettings());

  if (!open) return null;

  const c = THEME[theme];

  const set = (patch: Partial<WheelSettings>) => {
    setWs(saveWheelSettings(patch));
  };

  const setPalette = (p: WheelPalette) => set({ palette: p });

  const cards: { key: WheelPalette; name: string; subs: string[]; orb: React.CSSProperties }[] = [
    { key: 'heat', name: 'Heat', subs: ['real bencho', 'thermal ramp'], orb: orbHeatStyle },
    { key: 'goo', name: 'Goo', subs: ['pink-to-violet', 'gradient cloud'], orb: orbGooStyle },
    { key: 'frost', name: 'Frost', subs: ['emotchi milk', 'matte frosted'], orb: orbFrostStyle },
  ];

  const toggles: { key: keyof WheelSettings; name: string; sub: string }[] = [
    { key: 'magneticDock', name: 'Magnetic dock', sub: 'the nearest tool docks at the notch' },
    { key: 'flingInertia', name: 'Fling inertia', sub: 'flicks keep spinning with decay' },
    { key: 'fadeUnused', name: 'Fade unused orbs', sub: 'tools not in use sit frosted' },
    { key: 'showIcons', name: 'Show icons', sub: 'glyphs drawn on the orbs' },
  ];

  const Toggle: React.FC<{ on: boolean; onChange: (v: boolean) => void; label: string }> = ({ on, onChange, label }) => (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className="relative shrink-0 rounded-full transition-colors duration-150"
      style={{ width: 48, height: 24, background: on ? ACC : c.off }}
    >
      <span
        className="absolute top-[3px] rounded-full bg-white transition-transform duration-150"
        style={{ width: 18, height: 18, left: 3, transform: on ? 'translateX(24px)' : 'translateX(0)' }}
      />
    </button>
  );

  const Slider: React.FC<{
    label: string;
    value: number;
    min: number;
    max: number;
    step: number;
    display: (v: number) => string;
    onChange: (v: number) => void;
  }> = ({ label, value, min, max, step, display, onChange }) => {
    const fill = ((value - min) / (max - min)) * 100;
    return (
      <div className="pt-3">
        <div className="flex items-baseline justify-between">
          <span className="text-[13.5px] font-medium" style={{ color: c.ink }}>{label}</span>
          <span className="text-[11px] font-mono-tabular" style={{ color: c.sub }}>{display(value)}</span>
        </div>
        <input
          type="range"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="wr-range mt-1.5 w-full"
          style={{ ['--fill' as never]: `${fill}%` }}
        />
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-label="Wheel settings">
      <div className="absolute inset-0 wr-fade" style={{ background: 'rgba(13,13,15,0.45)' }} onClick={onClose} />
      <div
        className="wr-sheet absolute bottom-0 left-0 right-0 mx-auto max-w-[520px] max-h-[88vh] overflow-y-auto studio-scroll rounded-t-[28px]"
        style={{ background: c.sheet, paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        <div className="flex justify-center pt-2.5">
          <div className="h-1 w-10 rounded-full" style={{ background: c.grab }} />
        </div>
        <div className="flex items-center justify-between px-6 pb-3 pt-1">
          <h2 className="text-[22px] font-bold" style={{ color: c.ink }}>Wheel settings</h2>
          <button
            type="button"
            aria-label="Close wheel settings"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full"
            style={{ color: c.close }}
          >
            <svg width="13" height="13" viewBox="0 0 13 13" aria-hidden="true">
              <path d="M1 1 L12 12 M12 1 L1 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="px-6 pb-8">
          {/* WHEEL PALETTE */}
          <p className="pb-2 text-[11px] font-mono-tabular uppercase tracking-wider" style={{ color: c.label }}>
            Wheel palette
          </p>
          <div className="grid grid-cols-3 gap-2.5">
            {cards.map((card) => {
              const selected = ws.palette === card.key;
              return (
                <button
                  key={card.key}
                  type="button"
                  aria-pressed={selected}
                  aria-label={`${card.name} wheel palette`}
                  onClick={() => setPalette(card.key)}
                  className="relative rounded-2xl p-3 text-left transition-colors focus-ring"
                  style={{
                    background: c.card,
                    border: `2px solid ${selected ? ACC : c.border}`,
                  }}
                >
                  {selected && (
                    <span
                      className="absolute right-2.5 top-2.5 flex h-5 w-5 items-center justify-center rounded-full"
                      style={{ background: ACC }}
                    >
                      <svg width="9" height="9" viewBox="0 0 9 9" aria-hidden="true">
                        <path d="M1.5 4.5 L3.8 6.8 L7.5 2.2" fill="none" stroke="#FFFFFF" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>
                  )}
                  <span
                    className="mx-auto mb-2.5 block h-[52px] w-[52px] rounded-full"
                    style={card.orb}
                  />
                  <span className="text-[14px] font-bold" style={{ color: c.ink }}>{card.name}</span>
                  {card.subs.map((sub) => (
                    <span key={sub} className="block text-[11px] leading-snug" style={{ color: c.sub }}>{sub}</span>
                  ))}
                </button>
              );
            })}
          </div>

          {/* WHEEL FEEL */}
          <p className="pb-1 pt-6 text-[11px] font-mono-tabular uppercase tracking-wider" style={{ color: c.label }}>
            Wheel feel
          </p>
          <div className="divide-y divide-slate-200 dark:divide-white/10">
            {toggles.map((t) => (
              <div key={t.key} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="text-[13.5px] font-medium" style={{ color: c.ink }}>{t.name}</p>
                  <p className="text-[11px] leading-snug" style={{ color: c.sub }}>{t.sub}</p>
                </div>
                <Toggle
                  on={Boolean(ws[t.key])}
                  label={t.name}
                  onChange={(v) => set({ [t.key]: v } as Partial<WheelSettings>)}
                />
              </div>
            ))}
          </div>

          {/* SLIDERS */}
          <div className="pt-5" />
          <Slider
            label="Wheel size"
            value={ws.wheelSize}
            min={0.7}
            max={1.3}
            step={0.05}
            display={(v) => `${Math.round(v * 100)}%`}
            onChange={(v) => set({ wheelSize: v })}
          />
          <Slider
            label="Corner distance"
            value={ws.cornerDistance}
            min={2}
            max={24}
            step={1}
            display={(v) => `${v} px`}
            onChange={(v) => set({ cornerDistance: v })}
          />
        </div>
      </div>
    </div>
  );
};
