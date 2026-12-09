'use client';

import { useCallback, useEffect, useState } from 'react';

/** Starred messages stay on this phone only; the other side never learns about them. */
export interface Star { peerId: string; id: string; at: number }

const KEY = 'nexus.starred.v1';
const EVENT = 'nexus-starred';

export function readStars(): Star[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(list) ? list.filter(s => s && typeof s.id === 'string' && typeof s.peerId === 'string') : [];
  } catch {
    return [];
  }
}

export function toggleStar(list: Star[], peerId: string, id: string, at = Date.now()): Star[] {
  return list.some(s => s.id === id) ? list.filter(s => s.id !== id) : [{ peerId, id, at }, ...list].slice(0, 500);
}

export function useStars() {
  const [stars, setStars] = useState<Star[]>(() => (typeof window === 'undefined' ? [] : readStars()));
  useEffect(() => {
    const sync = () => setStars(readStars());
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  const toggle = useCallback((peerId: string, id: string) => {
    const next = toggleStar(readStars(), peerId, id);
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
    window.dispatchEvent(new Event(EVENT));
  }, []);
  return { stars, toggle, has: (id: string) => stars.some(s => s.id === id) };
}
