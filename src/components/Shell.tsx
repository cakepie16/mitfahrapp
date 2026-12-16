'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { useApp } from './AppContext';
import { Start } from './Start';
import { Anmelden } from './Anmelden';
import { Willkommen, profilVollstaendig } from './Willkommen';
import { Dialog, Laden, Leer } from './Ui';
import { AutoSeite } from './Auto';
import { binFahrer } from '@/lib/fahrer';
import { IconAuto, IconGlocke, IconLeute, IconListe, IconPerson, IconStatistik, IconZahnrad } from './Icons';

const ohneSlash = (p: string) => (p.length > 1 ? p.replace(/\/$/, '') : p);

function Navi({ admin, fahrer }: { admin: boolean; fahrer: boolean }) {
  const pfad = ohneSlash(usePathname() || '/');
  const eintraege = admin
    ? [
        { href: '/admin', text: 'Start', icon: <IconAuto /> },
        { href: '/admin/fahrten', text: 'Fahrten', icon: <IconListe /> },
        { href: '/admin/mitfahrer', text: 'Mitfahrer', icon: <IconLeute /> },
        { href: '/admin/statistik', text: 'Statistik', icon: <IconStatistik /> },
        { href: '/admin/einstellungen', text: 'Einstellungen', icon: <IconZahnrad /> },
      ]
    : [
        { href: '/', text: 'Fahrten', icon: <IconAuto /> },
        ...(fahrer ? [{ href: '/fahrer', text: 'Ich fahre', icon: <IconListe /> }] : []),
        { href: '/statistik', text: 'Statistik', icon: <IconStatistik /> },
        { href: '/profil', text: 'Profil', icon: <IconPerson /> },
      ];
  return (
    <nav className="navi" aria-label="Hauptnavigation">
      <div className="navi-innen">
        {eintraege.map((e) => (
          <Link
          key={e.href}
          href={e.href}
          className={pfad === e.href || (e.href === '/fahrer' && pfad.startsWith('/fahrer/')) ? 'aktiv' : ''}
          aria-current={pfad === e.href ? 'page' : undefined}
        >
            {e.icon}
            {e.text}
          </Link>
        ))}
      </div>
    </nav>
  );
}

function Glocke() {
  const { snap, be, neuLaden } = useApp();
  const [offen, setOffen] = useState(false);
  const liste = snap?.benachrichtigungen ?? [];
  const ungelesen = liste.filter((n) => !n.gelesen);
  const oeffnen = async () => {
    setOffen(true);
    if (ungelesen.length) {
      await be.gelesen(ungelesen.map((n) => n.id));
      neuLaden();
    }
  };
  const [erlaubnis, setErlaubnis] = useState<string>('default');
  useEffect(() => setErlaubnis(typeof Notification === 'undefined' ? 'nicht' : Notification.permission), [offen]);
  return (
    <>
      <button className="knopf rund leer" onClick={oeffnen} aria-label={`Benachrichtigungen${ungelesen.length ? `, ${ungelesen.length} neu` : ''}`} style={{ position: 'relative' }}>
        <IconGlocke />
        {ungelesen.length > 0 && (
          <span className="marke rot" style={{ position: 'absolute', top: 2, right: 0, padding: '0 6px', fontSize: 11 }}>
            {ungelesen.length}
          </span>
        )}
      </button>
      <Dialog offen={offen} schliessen={() => setOffen(false)} titel="Neuigkeiten">
        <div className="stapel">
          {erlaubnis === 'default' && (
            <button
              className="knopf klein"
              onClick={async () => {
                const r = await Notification.requestPermission();
                setErlaubnis(r);
              }}
            >
              Auch als Handy-Benachrichtigung anzeigen
            </button>
          )}
          {liste.length === 0 && <p className="leise">Noch nichts los hier. Ruhige Fahrt!</p>}
          {liste.map((n) => (
            <div key={n.id} className="kachel" style={{ borderColor: n.gelesen ? undefined : 'var(--rot)' }}>
              <div className="fett">{n.titel}</div>
              <div className="klein">{n.text}</div>
              <div className="klein leise">{new Date(n.erstellt_am).toLocaleString('de-AT', { dateStyle: 'short', timeStyle: 'short' })}</div>
            </div>
          ))}
        </div>
      </Dialog>
    </>
  );
}

function Warten({ status }: { status: string }) {
  const { be } = useApp();
  const gesperrt = status !== 'wartend';
  return (
    <div className="seite stapel" style={{ paddingTop: 40 }}>
      <Leer
        bild={<AutoSeite raederDrehen={false} className="" />}
        titel={gesperrt ? 'Dein Konto ist gesperrt' : 'Fast geschafft!'}
        text={gesperrt ? 'Du kannst gerade keine Fahrten buchen. Sprich am besten direkt mit dem Fahrer.' : 'Dein Konto wartet auf Freischaltung durch den Fahrer. Sobald es so weit ist, bekommst du Bescheid – dann heißt es: Einsteigen bitte!'}
      >
        <div className="reihe" style={{ justifyContent: 'center' }}>
          <Link className="knopf" href="/profil">
            Profil ansehen
          </Link>
          <button className="knopf leer" onClick={() => be.abmelden()}>
            Abmelden
          </button>
        </div>
      </Leer>
    </div>
  );
}

export function Shell({ children }: { children: ReactNode }) {
  const { bereit, angemeldet, snap, ladefehler, be } = useApp();
  const [startFertig, setStartFertig] = useState(false);
  const pfad = ohneSlash(usePathname() || '/');
  const adminBereich = pfad.startsWith('/admin');
  const admin = snap?.ich.rolle === 'admin';

  let inhalt: ReactNode;
  if (!bereit) inhalt = <Laden />;
  else if (!angemeldet) inhalt = <Anmelden />;
  else if (ladefehler || !snap)
    inhalt = (
      <div className="seite">
        <Leer titel="Hoppla, da hakt was" text={ladefehler ?? 'Die Daten konnten nicht geladen werden.'}>
          <div className="reihe" style={{ justifyContent: 'center' }}>
            <button className="knopf" onClick={() => location.reload()}>
              Nochmal versuchen
            </button>
            <button className="knopf leer" onClick={() => be.abmelden()}>
              Abmelden
            </button>
          </div>
        </Leer>
      </div>
    );
  else if (!admin && !profilVollstaendig(snap.ich) && pfad !== '/profil') inhalt = <Willkommen />;
  else if (!admin && snap.ich.status !== 'freigeschaltet' && pfad !== '/profil') inhalt = <Warten status={snap.ich.status} />;
  else if (adminBereich && !admin) inhalt = <Leer titel="Nur für den Fahrer" text="Dieser Bereich ist dem Fahrer vorbehalten." />;
  else if (!adminBereich && admin && pfad !== '/profil' && pfad !== '/') inhalt = <Leer titel="Fahrer-Ansicht" text="Als Fahrer findest du alles im Admin-Bereich."><Link className="knopf" href="/admin">Zur Fahrer-Ansicht</Link></Leer>;
  else inhalt = children;

  const zeigeNavi = angemeldet && snap && (admin || (profilVollstaendig(snap.ich) && snap.ich.status === 'freigeschaltet'));

  return (
    <>
      {!startFertig && <Start fertig={() => setStartFertig(true)} />}
      <header className="kopf">
        <div className="kopf-innen">
          <Link href={admin ? '/admin' : '/'} className="kopf-titel">
            <IconAuto style={{ width: 26, height: 26 }} />
            Mitfahren
          </Link>
          <div className="kopf-rechts">{angemeldet && snap && <Glocke />}</div>
        </div>
      </header>
      <main className="app">{startFertig ? inhalt : null}</main>
      {startFertig && zeigeNavi && <Navi admin={admin} fahrer={!!snap && binFahrer(snap)} />}
    </>
  );
}
