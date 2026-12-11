'use client';

import { useEffect } from 'react';

/** Service Worker für „Zum Homescreen hinzufügen“ und schnelleres Laden */
export function SwRegistrierung() {
  useEffect(() => {
    if (!('serviceWorker' in navigator) || process.env.NODE_ENV !== 'production') return;
    const base = process.env.NEXT_PUBLIC_BASE_PATH || '';
    navigator.serviceWorker.register(`${base}/sw.js`, { scope: `${base}/` }).catch((e) => console.warn('Service Worker', e));
  }, []);
  return null;
}
