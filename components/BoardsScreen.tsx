/**
 * Phone boards list (approved mobile-first mock hi-C). Real data only: the
 * rows come from the boards index, thumbs are real mini-renders, and the
 * check ring marks the board that is open. "New board" starts a blank
 * 1080x1080 board, exactly what its caption says. The three-dot overflow on
 * each row opens a bottom sheet with Rename / Share / Delete against the
 * real board store.
 * @license SPDX-License-Identifier: Apache-2.0
 */
import React, { useEffect, useRef, useState } from 'react';
import type { BoardMeta } from '../services/boardCloud';

interface BoardsScreenProps {
  boards: BoardMeta[];
  activeId: string;
  onOpenBoard: (id: string) => void;
  onNewBoard: () => void;
  onRenameBoard: (id: string, name: string) => void;
  onShareBoard: (id: string) => void;
  onDeleteBoard: (id: string) => void;
  theme: 'dark' | 'light';
}

/* Visible deploy tag: tells at a glance which build the phone is running.
   Stamped at build time, so it can only say when the shipped bundle was made. */
declare const __BUILD_STAMP__: string;
const BUILD_TAG = (() => {
  const iso = typeof __BUILD_STAMP__ === 'string' ? __BUILD_STAMP__ : '';
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return 'DEV BUILD';
  const mon = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][d.getMonth()];
  const hh = d.getHours();
  return `${mon} ${d.getDate()} - ${((hh + 11) % 12) + 1}:${String(d.getMinutes()).padStart(2, '0')}${hh < 12 ? 'A' : 'P'}`;
})();

function relTime(ts: number): string {
  const now = Date.now();
  const d = new Date(ts);
  const nowD = new Date();
  const sameDay = d.getFullYear() === nowD.getFullYear() && d.getMonth() === nowD.getMonth() && d.getDate() === nowD.getDate();
  if (sameDay) {
    const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    return `Modified today, ${time}`;
  }
  const days = Math.floor((now - ts) / 86400000);
  if (days < 1) return 'Modified 1 day ago';
  if (days < 30) return `Modified ${days} day${days === 1 ? '' : 's'} ago`;
  return `Modified ${d.toLocaleDateString([], { month: 'short', year: 'numeric' })}`;
}

const DotsIcon: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="12" cy="5" r="1.9" />
    <circle cx="12" cy="12" r="1.9" />
    <circle cx="12" cy="19" r="1.9" />
  </svg>
);

const PencilIcon: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z" />
    <path d="M13.5 6.5l3 3" />
  </svg>
);

const ShareIcon: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 3v11" />
    <path d="M8.5 6.5L12 3l3.5 3.5" />
    <path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1" />
  </svg>
);

const TrashIcon: React.FC<{ size?: number }> = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M4 7h16" />
    <path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    <path d="M6.5 7l1 12a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1l1-12" />
    <path d="M10 11v6" />
    <path d="M14 11v6" />
  </svg>
);

export const BoardsScreen: React.FC<BoardsScreenProps> = ({ boards, activeId, onOpenBoard, onNewBoard, onRenameBoard, onShareBoard, onDeleteBoard, theme }) => {
  const sorted = [...boards].sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0));
  const dark = theme === 'dark';
  const fg = dark ? '#F2F2F5' : '#1B1B20';
  const sub = dark ? '#8E8E99' : '#6B6B75';
  const hair = dark ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.08)';

  const [menuId, setMenuId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'menu' | 'rename' | 'confirm'>('menu');
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);
  const menuBoard = sorted.find((b) => b.id === menuId) || null;

  useEffect(() => {
    if (sheet === 'rename' && inputRef.current) {
      inputRef.current.focus();
      const len = inputRef.current.value.length;
      inputRef.current.setSelectionRange(len, len);
    }
  }, [sheet, menuId]);

  const openMenu = (b: BoardMeta) => { setMenuId(b.id); setSheet('menu'); setDraft(b.name); };
  const closeMenu = () => { setMenuId(null); setSheet('menu'); };
  const submitRename = () => {
    if (menuId && draft.trim()) onRenameBoard(menuId, draft);
    closeMenu();
  };

  const rowBtn = { display: 'flex', alignItems: 'center', gap: 14, width: '100%', padding: '13px 6px', background: 'none', border: 'none', borderBottom: `1px solid ${hair}`, color: fg, fontSize: 16.5, textAlign: 'left' as const, cursor: 'pointer', fontFamily: 'inherit' };
  const actionBtn = { flex: 1, padding: '13px 0', borderRadius: 13, fontSize: 16, fontWeight: 600, cursor: 'pointer', border: 'none', fontFamily: 'inherit' };

  return (
    <div style={{ position: 'absolute', inset: 0, background: dark ? '#0A0A0D' : '#F5F5F5', color: fg, overflowY: 'auto', WebkitOverflowScrolling: 'touch', fontFamily: 'inherit' }}>
      <div style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 20px)', padding: 'calc(env(safe-area-inset-top, 0px) + 20px) 24px 0' }}>
        <div style={{ fontSize: 24, fontWeight: 500, letterSpacing: '-0.01em' }}>Boards</div>
        <div style={{ fontSize: 13, color: sub, marginTop: 5 }}>
          {sorted.length} board{sorted.length === 1 ? '' : 's'}
        </div>
      </div>
      <div style={{ marginTop: 8 }}>
        {sorted.map((b) => (
          <div key={b.id} style={{ display: 'flex', alignItems: 'center', borderBottom: `1px solid ${hair}`, paddingLeft: 24, paddingRight: 6 }}>
            <button
              type="button"
              onClick={() => onOpenBoard(b.id)}
              aria-label={`Open board ${b.name}`}
              style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '14px 0', flex: 1, minWidth: 0, background: 'none', border: 'none', textAlign: 'left', cursor: 'pointer', color: fg, fontFamily: 'inherit' }}
            >
              <div style={{ width: 60, height: 60, borderRadius: 10, background: dark ? '#1B1B22' : '#FFFFFF', border: dark ? '1px solid rgba(255,255,255,0.05)' : '1px solid rgba(0,0,0,0.08)', overflow: 'hidden', flex: 'none', position: 'relative' }}>
                {b.thumb ? (
                  <img src={b.thumb} alt="" width={60} height={60} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
                ) : (
                  <div style={{ position: 'absolute', inset: 0, backgroundImage: 'radial-gradient(circle, ' + (dark ? '#33333E' : '#DFDFE3') + ' 1px, transparent 1.1px)', backgroundSize: '14px 14px' }} />
                )}
              </div>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 17, fontWeight: 500, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.name}</div>
                <div style={{ fontSize: 13, color: sub, marginTop: 3 }}>{relTime(b.savedAt ?? Date.now())}</div>
                <div style={{ fontSize: 9, fontFamily: "'JetBrains Mono', monospace", letterSpacing: '0.1em', color: dark ? '#6E6B78' : '#8A8A93', marginTop: 4 }}>{b.boards ?? 1} ARTBOARD{(b.boards ?? 1) === 1 ? '' : 'S'}</div>
              </div>
              <div style={{ marginLeft: 'auto', width: 40, height: 40, borderRadius: '50%', border: '2px solid #7A4A8C', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', opacity: b.id === activeId ? 1 : 0 }}>
                <div style={{ width: 32, height: 32, borderRadius: '50%', background: '#E3B4F5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none"><path d="M6.5 11.5L10 15l7.5-8" stroke="#3B1F4A" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </div>
              </div>
            </button>
            <button
              type="button"
              onClick={() => openMenu(b)}
              aria-label={`Board options: ${b.name}`}
              aria-haspopup="menu"
              style={{ width: 44, height: 44, flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'none', border: 'none', color: sub, cursor: 'pointer', borderRadius: '50%' }}
            >
              <DotsIcon />
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={onNewBoard}
        style={{ display: 'flex', alignItems: 'center', gap: 16, margin: '22px 24px 0', border: '1px solid rgba(255,255,255,0.08)', borderRadius: 14, padding: '14px 16px', width: 'calc(100% - 48px)', background: 'none', textAlign: 'left', cursor: 'pointer', color: fg, fontFamily: 'inherit' }}
      >
        <div style={{ width: 44, height: 44, borderRadius: '50%', background: 'radial-gradient(circle at 34% 28%, #F4DDFF, #DFB0F5 60%, #CFA2EC)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none', boxShadow: '0 6px 18px rgba(206,140,244,0.3)' }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#3B1F4A" strokeWidth="2.4" strokeLinecap="round"><path d="M12 5v14" /><path d="M5 12h14" /></svg>
        </div>
        <div>
          <div style={{ fontSize: 17, fontWeight: 600 }}>New board</div>
          <div style={{ fontSize: 12.5, color: dark ? '#5A5A66' : '#8A8A93', marginTop: 3 }}>starts a blank 1080 × 1080</div>
        </div>
      </button>
      <div
        style={{ margin: '18px 24px 0', fontFamily: "'JetBrains Mono', monospace", fontSize: 9, letterSpacing: '0.14em', color: dark ? '#4A4A55' : '#B0B0B8', textTransform: 'uppercase' }}
      >
        Build {BUILD_TAG}
      </div>
      <div style={{ height: 'calc(env(safe-area-inset-bottom, 0px) + 28px)' }} />
      {menuBoard && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Options for ${menuBoard.name}`}
          onClick={closeMenu}
          style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'flex-end' }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ width: '100%', background: dark ? '#14141A' : '#FFFFFF', borderRadius: '22px 22px 0 0', borderTop: `1px solid ${hair}`, padding: '18px 20px calc(env(safe-area-inset-bottom, 0px) + 18px)', boxShadow: '0 -18px 50px rgba(0,0,0,0.45)' }}
          >
            <div style={{ width: 44, height: 4, borderRadius: 2, background: dark ? '#2C2C35' : '#E4E4E9', margin: '0 auto 14px' }} />
            {sheet === 'menu' && (
              <div role="menu">
                <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: '0.14em', color: sub, textTransform: 'uppercase', marginBottom: 10 }}>Board</div>
                <div style={{ fontSize: 18, fontWeight: 600, color: fg, marginBottom: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{menuBoard.name}</div>
                <button type="button" role="menuitem" onClick={() => setSheet('rename')} style={{ ...rowBtn, borderBottom: `1px solid ${hair}` }}>
                  <PencilIcon />
                  <span>Rename</span>
                </button>
                <button type="button" role="menuitem" onClick={() => { onShareBoard(menuBoard.id); closeMenu(); }} style={{ ...rowBtn, borderBottom: `1px solid ${hair}` }}>
                  <ShareIcon />
                  <span>Share</span>
                </button>
                <button type="button" role="menuitem" onClick={() => setSheet('confirm')} style={{ ...rowBtn, borderBottom: 'none', color: '#F28B8B' }}>
                  <TrashIcon />
                  <span>Delete</span>
                </button>
              </div>
            )}
            {sheet === 'rename' && (
              <form onSubmit={(e) => { e.preventDefault(); submitRename(); }}>
                <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: '0.14em', color: sub, textTransform: 'uppercase', marginBottom: 10 }}>Rename board</div>
                <input
                  ref={inputRef}
                  value={draft}
                  maxLength={60}
                  onChange={(e) => setDraft(e.target.value)}
                  aria-label="Board name"
                  style={{ width: '100%', boxSizing: 'border-box', fontSize: 17, padding: '12px 14px', borderRadius: 12, color: fg, background: dark ? '#0E0E13' : '#F4F4F6', border: `1px solid ${hair}`, outline: 'none', fontFamily: 'inherit', marginBottom: 14 }}
                />
                <div style={{ display: 'flex', gap: 10 }}>
                  <button type="button" onClick={closeMenu} style={{ ...actionBtn, background: 'transparent', border: `1px solid ${hair}`, color: fg }}>Cancel</button>
                  <button type="submit" style={{ ...actionBtn, background: '#E3B4F5', color: '#3B1F4A' }} disabled={!draft.trim()}>Save name</button>
                </div>
              </form>
            )}
            {sheet === 'confirm' && (
              <div>
                <div style={{ fontFamily: "'JetBrains Mono', monospace", fontSize: 10, letterSpacing: '0.14em', color: '#F28B8B', textTransform: 'uppercase', marginBottom: 10 }}>Delete board</div>
                <div style={{ fontSize: 15.5, color: fg, lineHeight: 1.45, margin: '2px 0 14px' }}>
                  Delete “{menuBoard.name}”? This can't be undone.
                </div>
                <div style={{ display: 'flex', gap: 10 }}>
                  <button type="button" onClick={closeMenu} style={{ ...actionBtn, background: 'transparent', border: `1px solid ${hair}`, color: fg }}>Keep board</button>
                  <button
                    type="button"
                    onClick={() => { const id = menuBoard.id; closeMenu(); onDeleteBoard(id); }}
                    style={{ ...actionBtn, background: '#C9535A', color: '#FFFFFF' }}
                  >
                    Delete
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
