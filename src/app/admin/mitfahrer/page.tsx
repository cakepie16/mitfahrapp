'use client';

import { useState } from 'react';
import { useApp, useSnap } from '@/components/AppContext';
import { usePersonInfo } from '@/components/AdminFahrt';
import { Avatar, Leer, Sterne, useBestaetigen } from '@/components/Ui';
import { autoListe } from '@/lib/auto';
import { mitFahrerWerten } from '@/lib/fahrer';
import type { FahrerStatus, Profil } from '@/lib/types';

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

/** Weitere Fahrer: Anträge freischalten oder ablehnen, Fahrer sperren und wieder freischalten. */
function FahrerVerwaltung() {
  const { be, aktion } = useApp();
  const snap = useSnap();
  const { frage, element } = useBestaetigen();
  if (!snap.fahrer.length) return null;
  const name = (id: string) => snap.admin!.profile.find((p) => p.id === id)?.name ?? snap.personen[id]?.name ?? 'Unbekannt';
  const status = (id: string, s: FahrerStatus, text: string) => aktion(() => be.aendern('fahrer', { user_id: id }, { status: s }), text);
  const STATUS_TEXT: Record<FahrerStatus, string> = { beantragt: 'möchte Fahrer werden', aktiv: 'Fahrer', gesperrt: 'als Fahrer gesperrt' };
  const reihenfolge: FahrerStatus[] = ['beantragt', 'aktiv', 'gesperrt'];
  const liste = [...snap.fahrer].sort((a, b) => reihenfolge.indexOf(a.status) - reihenfolge.indexOf(b.status));
  const entfernen = async (id: string) => {
    if (await frage(`${name(id)} als Fahrer entfernen?`, <p style={{ margin: 0 }}>Die Fahrer-Einstellungen werden gelöscht. Bereits angelegte Fahrten bleiben erhalten.</p>, 'Entfernen'))
      aktion(() => be.loeschen('fahrer', { user_id: id }), 'Entfernt');
  };
  return (
    <div className="stapel">
      <h2 style={{ margin: 0 }}>Fahrer</h2>
      {liste.map((fa) => {
        const fahrten = snap.fahrten.filter((f) => f.fahrer_id === fa.user_id && f.status !== 'verworfen').length;
        const autos = autoListe(mitFahrerWerten(snap.einstellungen!, fa));
        return (
          <div key={fa.user_id} className={`karte stapel${fa.status === 'beantragt' ? ' hinweis' : ''}`} style={{ gap: 8 }}>
            <div className="reihe">
              <Avatar name={name(fa.user_id)} bild={snap.personen[fa.user_id]?.bild ?? null} groesse={44} />
              <div style={{ flex: 1 }}>
                <strong>{name(fa.user_id)}</strong>
                <div className="klein leise">
                  {STATUS_TEXT[fa.status]} · {fahrten} Fahrt{fahrten === 1 ? '' : 'en'} · {autos.map((x) => `${x.name} (${x.plaetze + 1} Sitze)`).join(', ')}
                </div>
                <div className="klein leise">
                  Max. Umweg {fa.max_umweg_km} km · {fa.standard_verbrauch} l/100 km · {fa.standard_spritpreis} €/l
                  {fa.heimadresse ? ` · fährt nach ${fa.heimadresse.split(',')[0]}` : ''}
                </div>
              </div>
            </div>
            <div className="reihe" style={{ gap: 6 }}>
              {fa.status === 'beantragt' && (
                <>
                  <button className="knopf rot klein" onClick={() => status(fa.user_id, 'aktiv', 'Als Fahrer freigeschaltet')}>
                    Freischalten
                  </button>
                  <button className="knopf klein" onClick={() => status(fa.user_id, 'gesperrt', 'Abgelehnt')}>
                    Ablehnen
                  </button>
                </>
              )}
              {fa.status === 'aktiv' && (
                <button className="knopf klein" onClick={() => status(fa.user_id, 'gesperrt', 'Als Fahrer gesperrt')}>
                  Sperren
                </button>
              )}
              {fa.status === 'gesperrt' && (
                <button className="knopf klein" onClick={() => status(fa.user_id, 'aktiv', 'Wieder freigeschaltet')}>
                  Freischalten
                </button>
              )}
              <button className="knopf leer klein" onClick={() => entfernen(fa.user_id)}>
                Entfernen
              </button>
            </div>
          </div>
        );
      })}
      {element}
    </div>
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

      <FahrerVerwaltung />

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
