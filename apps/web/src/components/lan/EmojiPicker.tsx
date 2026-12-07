'use client';

import { useMemo, useRef, useState } from 'react';
import { Icon } from '@/components/lan/Icon';
import { Sheet } from '@/components/lan/Sheet';
import { EMOJI_GROUPS } from '@/components/lan/emojiData';

const RECENT_KEY = 'nexus.recentEmoji.v1';

export function loadRecent(): string[] {
  try { const value = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]'); return Array.isArray(value) ? value.filter(item => typeof item === 'string') : []; } catch { return []; }
}
export function saveRecent(list: string[]) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list)); } catch { /* storage blocked */ }
}

/** Full reaction picker: search, recently used, and the usual keyboard groups. */
export function EmojiPicker({ open, recent, onClose, onPick }: { open: boolean; recent: string[]; onClose: () => void; onPick: (emoji: string) => void }) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState('Recent');
  const grid = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => {
    const all: [string, string[]][] = [];
    if (recent.length) all.push(['Recent', recent.slice(0, 16)]);
    for (const [name, items] of EMOJI_GROUPS) all.push([name, items.map(item => item[0])]);
    return all;
  }, [recent]);
  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    const words = q.split(/\s+/);
    const out: string[] = [];
    for (const [, items] of EMOJI_GROUPS) for (const [emoji, keys] of items) if (words.every(word => keys.includes(word)) && !out.includes(emoji)) out.push(emoji);
    return out;
  }, [query]);

  const jump = (name: string) => {
    setActive(name);
    setQuery('');
    window.requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>(`[data-group="${name}"]`)?.scrollIntoView({ block: 'start' }));
  };
  const cell = (emoji: string) => (
    <button key={emoji} type="button" aria-label={`React ${emoji}`} onClick={() => onPick(emoji)}
      className="flex aspect-square items-center justify-center rounded-full text-[28px] leading-none active:bg-[var(--fill)]">{emoji}</button>
  );

  return (
    <Sheet open={open} onClose={() => { setQuery(''); onClose(); }} label="Add a reaction">
      <p className="pt-2 text-[20px] font-semibold tracking-[-0.02em]">Add a reaction</p>
      <label className="mt-4 flex h-11 items-center gap-2.5 rounded-full pl-4 pr-1" style={{ background: 'var(--fill)' }}>
        <Icon name="search" size={18} style={{ color: 'var(--ink-faint)' }} />
        <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search emoji" aria-label="Search emoji" className="nx-hand-ph h-full min-w-0 flex-1 bg-transparent text-[16px] outline-none" />
        {query && <button type="button" aria-label="Clear search" onClick={() => setQuery('')} className="flex h-10 w-10 items-center justify-center"><Icon name="close" size={18} /></button>}
      </label>
      {!results && (
        <div className="-mx-5 mt-3 flex gap-1.5 overflow-x-auto px-5 pb-1" role="tablist" aria-label="Emoji groups" style={{ scrollbarWidth: 'none' }}>
          {groups.map(([name]) => (
            <button key={name} type="button" role="tab" aria-selected={active === name} onClick={() => jump(name)}
              className="h-8 shrink-0 rounded-full px-3 text-[13px] font-medium"
              style={{ background: active === name ? 'var(--ink)' : 'var(--fill)', color: active === name ? '#fff' : 'var(--ink)' }}>{name}</button>
          ))}
        </div>
      )}
      <div ref={grid} className="mt-2 h-[42vh] overflow-y-auto" onScroll={event => {
        if (results) return;
        const box = event.currentTarget;
        const heads = [...box.querySelectorAll<HTMLElement>('[data-group]')];
        const top = box.scrollTop + 8;
        let current = heads[0]?.dataset.group || 'Recent';
        for (const head of heads) if (head.offsetTop - box.offsetTop <= top) current = head.dataset.group || current;
        if (current !== active) setActive(current);
      }}>
        {results ? (
          results.length
            ? <div className="grid grid-cols-8 gap-0.5">{results.map(cell)}</div>
            : <p className="pt-10 text-center text-[14px]" style={{ color: 'var(--ink-soft)' }}>No emoji for “{query.trim()}”</p>
        ) : groups.map(([name, items]) => (
          <section key={name}>
            <p data-group={name} className="pb-1 pt-3 text-[13px] font-medium" style={{ color: 'var(--ink-soft)' }}>{name === 'Recent' ? 'Recently used' : name}</p>
            <div className="grid grid-cols-8 gap-0.5">{items.map(cell)}</div>
          </section>
        ))}
      </div>
    </Sheet>
  );
}
