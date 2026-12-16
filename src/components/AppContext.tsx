'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { backend, fehlerText, type Backend } from '@/lib/backend';
import type { Snapshot } from '@/lib/types';
import { synchronisieren } from '@/lib/admin';
import { binFahrer } from '@/lib/fahrer';

interface AppZustand {
  be: Backend;
  bereit: boolean;
  angemeldet: boolean;
  snap: Snapshot | null;
  ladefehler: string | null;
  jetzt: Date;
  neuLaden: () => Promise<void>;
  toast: (text: string, rot?: boolean) => void;
  aktion: <T>(f: () => Promise<T>, erfolg?: string) => Promise<T | undefined>;
}

const Ctx = createContext<AppZustand | null>(null);

export function useApp(): AppZustand {
  const c = useContext(Ctx);
  if (!c) throw new Error('useApp außerhalb von AppProvider');
  return c;
}

/** Bequemer Zugriff, wenn die Seite nur mit geladenen Daten angezeigt wird. */
export function useSnap(): Snapshot {
  const { snap } = useApp();
  if (!snap) throw new Error('Keine Daten');
  return snap;
}

async function systemBenachrichtigung(titel: string, text: string) {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(titel, { body: text, icon: 'icon-192.png', tag: titel });
    else new Notification(titel, { body: text });
  } catch {
    /* */
  }
}

/** Ohne Supabase-Zugangsdaten gibt es nichts zu laden – Hinweis statt App. */
function NichtEingerichtet() {
  return (
    <main className="app">
      <div className="seite karte weiss" style={{ marginTop: 40 }}>
        <h1>Noch keine Datenbank verbunden</h1>
        <p>
          Trag <code>NEXT_PUBLIC_SUPABASE_URL</code> und <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> in <code>.env.local</code> ein (bzw. als
          Variablen im GitHub-Repository). Die Anleitung steht in der README.
        </p>
      </div>
    </main>
  );
}

export function AppProvider({ children }: { children: ReactNode }) {
  const be = useMemo(() => backend(), []);
  useEffect(() => {
    try {
      localStorage.removeItem('mitfahr:demo'); // alte Demo-Daten aus früheren Versionen entfernen
    } catch {
      /* */
    }
  }, []);
  if (!be) return <NichtEingerichtet />;
  return <AppProviderMitBackend be={be}>{children}</AppProviderMitBackend>;
}

function AppProviderMitBackend({ be, children }: { be: Backend; children: ReactNode }) {
  const [bereit, setBereit] = useState(false);
  const [angemeldet, setAngemeldet] = useState(false);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [ladefehler, setLadefehler] = useState<string | null>(null);
  const [toastText, setToastText] = useState<{ text: string; rot: boolean } | null>(null);
  const [jetzt, setJetzt] = useState(() => new Date());
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const bekannt = useRef<Set<string> | null>(null);
  const ladeNr = useRef(0);

  const toast = useCallback((text: string, rot = false) => {
    setToastText({ text, rot });
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToastText(null), 3200);
  }, []);

  const neuLaden = useCallback(async () => {
    const nr = ++ladeNr.current;
    const s = await be.sitzung();
    if (!s) {
      setAngemeldet(false);
      setSnap(null);
      setBereit(true);
      return;
    }
    try {
      const daten = await be.laden();
      if (nr !== ladeNr.current) return;
      setAngemeldet(true);
      setSnap(daten);
      setLadefehler(null);
      // Neue Benachrichtigungen auch als System-Benachrichtigung zeigen (wenn erlaubt)
      const ids = new Set(daten.benachrichtigungen.map((n) => n.id));
      if (bekannt.current) {
        for (const n of daten.benachrichtigungen) if (!bekannt.current.has(n.id) && !n.gelesen) systemBenachrichtigung(n.titel, n.text);
      }
      bekannt.current = ids;
      if (daten.admin || binFahrer(daten)) {
        synchronisieren(be, daten).then((geaendert) => {
          if (geaendert) neuLaden();
        });
      }
    } catch (e) {
      console.error(e);
      setLadefehler(fehlerText(e));
      setAngemeldet(true);
    } finally {
      setBereit(true);
    }
  }, [be]);

  const aktion = useCallback(
    async <T,>(f: () => Promise<T>, erfolg?: string): Promise<T | undefined> => {
      try {
        const r = await f();
        if (erfolg) toast(erfolg);
        await neuLaden();
        return r;
      } catch (e) {
        console.error(e);
        toast(fehlerText(e), true);
        return undefined;
      }
    },
    [neuLaden, toast],
  );

  useEffect(() => {
    neuLaden();
    const ab1 = be.beiAuthAenderung(() => neuLaden());
    const ab2 = be.abonnieren(() => neuLaden());
    const fokus = () => document.visibilityState === 'visible' && neuLaden();
    document.addEventListener('visibilitychange', fokus);
    const uhr = setInterval(() => setJetzt(new Date()), 20000);
    return () => {
      ab1();
      ab2();
      document.removeEventListener('visibilitychange', fokus);
      clearInterval(uhr);
    };
  }, [be, neuLaden]);

  const wert = useMemo(
    () => ({ be, bereit, angemeldet, snap, ladefehler, jetzt, neuLaden, toast, aktion }),
    [be, bereit, angemeldet, snap, ladefehler, jetzt, neuLaden, toast, aktion],
  );

  return (
    <Ctx.Provider value={wert}>
      {children}
      {toastText && (
        <div className={`toast${toastText.rot ? ' rot' : ''}`} role="status" aria-live="polite">
          {toastText.text}
        </div>
      )}
    </Ctx.Provider>
  );
}
