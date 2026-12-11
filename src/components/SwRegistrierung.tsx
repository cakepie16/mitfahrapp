'use client';

import { useEffect } from 'react';

/** Service Worker für „Zum Homescreen hinzufügen“ und schnelleres Laden */
export function SwRegistrierung() {
  // Schutz gegen Clickjacking: Die App darf nicht in einer fremden Seite (iframe) laufen.
  useEffect(() => {
    if (window.top === window.self) return;
    try {
      window.top!.location.href = window.location.href;
    } catch {
      document.body.innerHTML = '';
    }
  }, []);

  useEffect(() => {
    if (!('serviceWorker' in navigator) || process.env.NODE_ENV !== 'production') return;
    const base = process.env.NEXT_PUBLIC_BASE_PATH || '';
    navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` }).catch((e) => console.warn('Service Worker', e));
  }, []);
  return null;
}
