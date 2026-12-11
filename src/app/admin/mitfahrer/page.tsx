'use client';

import { useState } from 'react';
import { useApp, useSnap } from '@/components/AppContext';
import { usePersonInfo } from '@/components/AdminFahrt';
import { Avatar, Leer, Sterne, useBestaetigen } from '@/components/Ui';
import type { Profil } from '@/lib/types';

function Notiz({ p }: { p: Profil }) {
  const { be, aktion } = useApp();
  const snap = useSnap();
  const bew = snap.admin!.bewertungen[p.id];
  const [text, setText] = useState(bew?.notiz ?? '');
  return (
    <input
      type="text"
      placeholder="Notiz (nur für dich)"
      value={text}
      maxLength={120}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => {
        if (text !== (bew?.notiz ?? '')) aktion(() => be.einfuegen('bewertung', { user_id: p.id, sterne: bew?.sterne ?? 3, notiz: text || null, geaendert_am: new Date().toISOString() }), 'Notiz gespeichert');
      }}
    />
  );
}

export default function MitfahrerVerwalten() {
  const { be, aktion } = useApp();
  const snap = useSnap();
  const info = usePersonInfo();
  const { frage, element } = useBestaetigen();
  const alle = snap.admin!.profile.filter((p) => p.rolle === 'mitfahrer');
  const wartend = alle.filter((p) => p.status === 'wartend');
  const aktiv = alle.filter((p) => p.status === 'freigeschaltet');
  const gesperrt = alle.filter((p) => p.status === 'gesperrt' || p.status === 'abgelehnt');

  const sterneSetzen = (p: Profil, n: number) =>
    aktion(() => be.einfuegen('bewertung', { user_id: p.id, sterne: n, notiz: snap.admin!.bewertungen[p.id]?.notiz ?? null, geaendert_am: new Date().toISOString() }));

  const loeschen = async (p: Profil) => {
    if (await frage(`${p.name ?? p.email} löschen?`, <p style={{ margin: 0 }}>Konto, Bild und Adressen werden gelöscht. Vergangene Fahrten bleiben anonym in der Statistik.</p>, 'Löschen'))
      aktion(() => be.userLoeschen(p.id), 'Gelöscht');
  };

  const bild = (p: Profil) => snap.personen[p.id]?.bild ?? null;

  return (
    <div className="seite stapel">
      <h1>Mitfahrer</h1>

      {wartend.length > 0 && (
        <div className="stapel">
          <h2 style={{ margin: 0 }}>Warten auf Freischaltung</h2>
          {wartend.map((p) => (
            <div key={p.id} className="karte hinweis stapel" style={{ gap: 8 }}>
              <div className="reihe">
                <Avatar name={p.name} bild={bild(p)} groesse={52} />
                <div style={{ flex: 1 }}>
                  <strong>{p.name ?? '(noch kein Name)'}</strong>
                  <div className="klein leise">{p.email}</div>
                  <div className="klein leise">
                    {p.datenschutz_zugestimmt_am ? 'Profil vollständig' : 'Füllt gerade sein Profil aus'} · seit {new Date(p.erstellt_am).toLocaleDateString('de-AT')}
                  </div>
                </div>
              </div>
              <div className="reihe" style={{ justifyContent: 'flex-end' }}>
                <button className="knopf klein" onClick={() => aktion(() => be.profilStatus(p.id, 'abgelehnt'), 'Abgelehnt')}>
                  Ablehnen
                </button>
                <button className="knopf rot klein" onClick={() => aktion(() => be.profilStatus(p.id, 'freigeschaltet'), 'Freigeschaltet – Einsteigen bitte!')}>
                  Freischalten
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <h2 style={{ margin: '6px 0 0' }}>Freigeschaltet ({aktiv.length})</h2>
      {aktiv.length === 0 && <Leer titel="Noch niemand freigeschaltet" text="Sobald sich jemand anmeldet, taucht er oben auf." />}
      {aktiv.map((p) => {
        const i = info(p.id);
        return (
          <div key={p.id} className="karte stapel" style={{ gap: 8 }}>
            <div className="reihe" style={{ alignItems: 'flex-start' }}>
              <Avatar name={p.name} bild={bild(p)} groesse={48} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="reihe-zwischen">
                  <strong>{p.name}</strong>
                  <Sterne wert={i.sterne} aendern={(n) => sterneSetzen(p, n)} />
                </div>
                <div className="klein leise">
                  {i.zuv} % zuverlässig · {i.punkte} Punkte · {i.bisher}× mitgefahren{i.sterne == null ? ' · noch nicht bewertet (zählt wie 3 Sterne)' : ''}
                </div>
                <div className="klein leise">{p.heimadresse}</div>
              </div>
            </div>
            <Notiz p={p} />
            <div className="reihe" style={{ justifyContent: 'flex-end', gap: 6 }}>
              <button className="knopf leer klein" onClick={() => loeschen(p)}>
                Löschen
              </button>
              <button className="knopf klein" onClick={() => aktion(() => be.profilStatus(p.id, 'gesperrt'), 'Gesperrt')}>
                Sperren
              </button>
            </div>
          </div>
        );
      })}

      {gesperrt.length > 0 && (
        <>
          <h2 style={{ margin: '6px 0 0' }}>Gesperrt / abgelehnt</h2>
          {gesperrt.map((p) => (
            <div key={p.id} className="karte reihe-zwischen">
              <span className="reihe">
                <Avatar name={p.name} bild={bild(p)} groesse={36} />
                {p.name ?? p.email}
              </span>
              <span className="reihe" style={{ gap: 6 }}>
                <button className="knopf leer klein" onClick={() => loeschen(p)}>
                  Löschen
                </button>
                <button className="knopf klein" onClick={() => aktion(() => be.profilStatus(p.id, 'freigeschaltet'), 'Wieder freigeschaltet')}>
                  Freischalten
                </button>
              </span>
            </div>
          ))}
        </>
      )}
      <p className="klein leise">Die Sterne siehst nur du – Mitfahrer sehen weder ihre eigene noch fremde Bewertungen.</p>
      {element}
    </div>
  );
}
