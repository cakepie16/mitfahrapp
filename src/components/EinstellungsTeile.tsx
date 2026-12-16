'use client';

// Bausteine der Einstellungen, die der Admin und weitere Fahrer gemeinsam nutzen
import { useState } from 'react';
import { useSnap } from './AppContext';
import { AdressSuche } from './Formular';
import { Sitzplan } from './Sitzplan';
import { gueltigeFarbe } from './Auto';
import { autoListe, neueAutoId, standardAuto } from '@/lib/auto';
import { SITZE_MAX, SITZE_MIN, SITZE_STANDARD } from '@/lib/logic';
import type { Auto, Einstellungen, Ort } from '@/lib/types';

export function Zahl({ label, wert, setzen, schritt = 1, min = 0, max, hilfe, einheit }: { label: string; wert: number; setzen: (n: number) => void; schritt?: number; min?: number; max?: number; hilfe?: string; einheit?: string }) {
  return (
    <label className="feld">
      {label}
      <div className="reihe" style={{ gap: 8, flexWrap: 'nowrap' }}>
        <input type="number" inputMode="decimal" step={schritt} min={min} max={max} value={Number.isFinite(wert) ? wert : ''} onChange={(e) => setzen(e.target.value === '' ? NaN : Number(e.target.value))} />
        {einheit && <span className="leise" style={{ whiteSpace: 'nowrap', fontWeight: 400 }}>{einheit}</span>}
      </div>
      {hilfe && <span className="hilfe">{hilfe}</span>}
    </label>
  );
}

export const ort = (label: string, lat: number | null, lng: number | null): Ort | null => (label && lat != null && lng != null ? { label, lat, lng } : null);

const LACKE: { name: string; farbe: string | null }[] = [
  { name: 'Silbergrau', farbe: null },
  { name: 'Weiß', farbe: '#f2f2f0' },
  { name: 'Schwarz', farbe: '#2a2b2e' },
  { name: 'Dunkelgrau', farbe: '#5f6368' },
  { name: 'Rot', farbe: '#c62828' },
  { name: 'Blau', farbe: '#1f5bb5' },
  { name: 'Grün', farbe: '#2e7d32' },
  { name: 'Gelb', farbe: '#f2c230' },
];

/** Ein Auto bearbeiten: Name, Sitzanzahl, Lackfarbe (mit Vorschau) */
function AutoBearbeiten({ auto, standard, einziges, aendern, alsStandard, entfernen }: {
  auto: Auto;
  standard: boolean;
  einziges: boolean;
  aendern: (patch: Partial<Auto>) => void;
  alsStandard: () => void;
  entfernen: () => void;
}) {
  const snap = useSnap();
  const sitze = auto.plaetze + 1;
  const farbe = gueltigeFarbe(auto.farbe) ? auto.farbe : null;
  const eigene = farbe && !LACKE.some((l) => l.farbe === farbe);
  return (
    <div className="kachel stapel" style={{ gap: 12 }}>
      <div className="reihe" style={{ alignItems: 'flex-start', gap: 16 }}>
        <div className="stapel" style={{ flex: 1, minWidth: 200, gap: 12 }}>
          <label className="feld">
            Name / Modell
            <input type="text" value={auto.name} maxLength={40} placeholder="z. B. VW Golf" onChange={(x) => aendern({ name: x.target.value })} />
          </label>
          <label className="feld">
            Sitze (mit Fahrer)
            <select value={sitze} onChange={(x) => aendern({ plaetze: Number(x.target.value) - 1 })}>
              {Array.from({ length: SITZE_MAX - SITZE_MIN + 1 }, (_, i) => SITZE_MIN + i).map((n) => (
                <option key={n} value={n}>
                  {n} Sitze{n === SITZE_STANDARD ? ' (Standard)' : ''}
                </option>
              ))}
            </select>
            <span className="klein leise">
              {sitze - 1 === 1 ? '1 Platz' : `${sitze - 1} Plätze`} für Mitfahrer{sitze >= 6 ? ' – mit dritter Sitzreihe' : ''}
            </span>
          </label>
          <div className="feld">
            Farbe (freiwillig)
            <div className="reihe" style={{ gap: 8, flexWrap: 'wrap' }}>
              {LACKE.map((l) => (
                <button
                  key={l.name}
                  type="button"
                  className={`lack${farbe === l.farbe ? ' gewaehlt' : ''}`}
                  title={l.name}
                  aria-label={l.name}
                  aria-pressed={farbe === l.farbe}
                  style={{ background: l.farbe ?? 'linear-gradient(135deg, #f6f6f7, #b8babe)' }}
                  onClick={() => aendern({ farbe: l.farbe })}
                />
              ))}
              <label className={`lack eigene${eigene ? ' gewaehlt' : ''}`} title="Eigene Farbe" style={eigene ? { background: farbe! } : undefined}>
                <input type="color" value={farbe ?? '#888888'} onChange={(x) => aendern({ farbe: x.target.value })} aria-label="Eigene Farbe" />
              </label>
            </div>
          </div>
        </div>
        <Sitzplan fahrer={{ name: snap.ich.name ?? 'Ich', bild: snap.meinBild }} bruder={null} sitze={{}} plaetze={auto.plaetze} farbe={farbe} breite={110} />
      </div>
      {!einziges && (
        <div className="reihe" style={{ gap: 8 }}>
          {standard ? (
            <span className="marke schwarz">Standardauto</span>
          ) : (
            <button type="button" className="knopf klein" onClick={alsStandard}>
              Als Standard
            </button>
          )}
          <button type="button" className="knopf leer klein" onClick={entfernen}>
            Entfernen
          </button>
        </div>
      )}
    </div>
  );
}

/** Autos des Fahrers: Neue Fahrten fahren mit dem Standardauto, bei jeder Fahrt kann man ein anderes wählen. */
export function AutosKarte({ e, set, eingebettet = false }: { e: Einstellungen; set: <K extends keyof Einstellungen>(k: K, v: Einstellungen[K]) => void; eingebettet?: boolean }) {
  const liste = autoListe(e);
  const std = standardAuto(e).id;
  const setListe = (l: Auto[]) => set('autos', l);
  const Titel = eingebettet ? 'h3' : 'h2';
  return (
    <div className={eingebettet ? 'stapel' : 'karte stapel'}>
      <Titel style={{ margin: eingebettet ? '6px 0 0' : 0 }}>{liste.length > 1 ? 'Autos' : 'Auto'}</Titel>
      <span className="klein leise">
        {liste.length > 1
          ? 'Neue Fahrten fahren mit dem Standardauto. Bei jeder Fahrt kannst du unter „Details“ ein anderes Auto wählen.'
          : 'Fährst du manchmal mit einem anderen Auto? Füg es hinzu – dann kannst du es bei jeder Fahrt auswählen.'}
      </span>
      {liste.map((a) => (
        <AutoBearbeiten
          key={a.id}
          auto={a}
          standard={a.id === std}
          einziges={liste.length === 1}
          aendern={(patch) => setListe(liste.map((x) => (x.id === a.id ? { ...x, ...patch } : x)))}
          alsStandard={() => {
            if (!e.autos?.length) setListe(liste);
            set('standard_auto_id', a.id);
          }}
          entfernen={() => {
            const rest = liste.filter((x) => x.id !== a.id);
            setListe(rest);
            if (a.id === std) set('standard_auto_id', rest[0].id);
          }}
        />
      ))}
      <button
        type="button"
        className="knopf klein"
        style={{ alignSelf: 'flex-start' }}
        disabled={liste.length >= 5}
        onClick={() => setListe([...liste, { id: neueAutoId(), name: `Auto ${liste.length + 1}`, farbe: null, plaetze: SITZE_STANDARD - 1 }])}
      >
        + Auto hinzufügen
      </button>
    </div>
  );
}

/** Wegpunkte legen die normale Strecke fest (z. B. „über Pasching und Oftering“). */
export function Wegpunkte({ liste, setzen }: { liste: Ort[]; setzen: (l: Ort[]) => void }) {
  const [neu, setNeu] = useState(0);
  return (
    <div className="feld">
      <span>
        Meine Strecke führt über <span className="hilfe">(Wegpunkte in Fahrtrichtung, freiwillig)</span>
      </span>
      {liste.map((w, i) => (
        <div key={`${w.lat},${w.lng},${i}`} className="reihe" style={{ gap: 6 }}>
          <span className="klein" style={{ flex: 1 }}>
            {i + 1}. {w.label}
          </span>
          <button type="button" className="knopf leer klein" disabled={i === 0} aria-label="Nach oben" onClick={() => setzen(liste.map((x, j) => (j === i - 1 ? liste[i] : j === i ? liste[i - 1] : x)))}>
            ↑
          </button>
          <button type="button" className="knopf leer klein" aria-label={`${w.label} entfernen`} onClick={() => setzen(liste.filter((_, j) => j !== i))}>
            Entfernen
          </button>
        </div>
      ))}
      {liste.length < 3 && (
        <AdressSuche
          key={neu}
          wert={null}
          aendern={(o) => {
            if (!o) return;
            setzen([...liste, o]);
            setNeu((n) => n + 1);
          }}
          platzhalter="Ort hinzufügen, z. B. Oftering"
        />
      )}
      <span className="klein leise">Ohne Wegpunkte nimmt der Routendienst die schnellste Strecke. Mitfahrer-Ziele werden passend dazwischen eingeplant.</span>
    </div>
  );
}

