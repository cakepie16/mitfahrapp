'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useApp, useSnap } from '@/components/AppContext';
import { AdressSuche, BildAuswahl } from '@/components/Formular';
import { Sitzplan } from '@/components/Sitzplan';
import { gueltigeFarbe } from '@/components/Auto';
import type { Auto, Einstellungen, Ort, PersonTyp } from '@/lib/types';
import { autoListe, autoVon, neueAutoId, standardAuto } from '@/lib/auto';
import { abfahrt, belegtSitz, datumText, fristen, wochentagName, SITZE_MAX, SITZE_MIN, SITZE_STANDARD } from '@/lib/logic';
import { icsDateiImportieren, synchronisieren } from '@/lib/admin';

function Zahl({ label, wert, setzen, schritt = 1, min = 0, max, hilfe, einheit }: { label: string; wert: number; setzen: (n: number) => void; schritt?: number; min?: number; max?: number; hilfe?: string; einheit?: string }) {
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

const ort = (label: string, lat: number | null, lng: number | null): Ort | null => (label && lat != null && lng != null ? { label, lat, lng } : null);

function Stundenplan() {
  const { be, aktion, toast } = useApp();
  const snap = useSnap();
  const a = snap.admin!;
  const e = snap.einstellungen!;
  const datei = useRef<HTMLInputElement>(null);
  const [dateiFuer, setDateiFuer] = useState<PersonTyp>('ich');
  const startWoche = (p: PersonTyp) => Object.fromEntries([1, 2, 3, 4, 5].map((wt) => [wt, a.stundenplan.find((s) => s.person === p && s.wochentag === wt)?.unterrichtsende ?? '']));
  const [woche, setWoche] = useState<Record<PersonTyp, Record<number, string>>>({ ich: startWoche('ich'), bruder: startWoche('bruder') });
  const [urls, setUrls] = useState<Record<PersonTyp, string>>({
    ich: a.quellen.find((q) => q.person === 'ich')?.ical_url ?? '',
    bruder: a.quellen.find((q) => q.person === 'bruder')?.ical_url ?? '',
  });
  const name = (p: PersonTyp) => (p === 'ich' ? 'Ich' : e.bruder_name);

  const wocheSpeichern = () =>
    aktion(async () => {
      for (const p of ['ich', 'bruder'] as PersonTyp[]) {
        await be.loeschen('stundenplan', { person: p });
        const zeilen = Object.entries(woche[p])
          .filter(([, t]) => t)
          .map(([wt, t]) => ({ person: p, wochentag: Number(wt), unterrichtsende: t, gueltig_ab: null, gueltig_bis: null }));
        if (zeilen.length) await be.einfuegen('stundenplan', zeilen);
      }
    }, 'Stundenplan gespeichert');

  const urlsSpeichern = () =>
    aktion(async () => {
      for (const p of ['ich', 'bruder'] as PersonTyp[]) {
        const q = a.quellen.find((x) => x.person === p);
        await be.einfuegen('stundenplan_quelle', { person: p, ical_url: urls[p].trim() || null, zuletzt_importiert: q?.zuletzt_importiert ?? null, import_von: q?.import_von ?? null, import_bis: q?.import_bis ?? null });
      }
      if (urls.ich || urls.bruder) toast(await be.icalImport());
    });

  return (
    <div className="karte stapel">
      <h2 style={{ margin: 0 }}>Stundenpläne</h2>
      <p className="klein leise" style={{ margin: 0 }}>
        Aus dem Unterrichtsende schlägt die App Fahrten vor und plant {e.bruder_name} automatisch ein. Am besten per WebUntis-Abo (iCal-Link: in WebUntis
        unter „Mein Stundenplan“ → Abonnieren). Der Wochenplan unten ist die Ausweichlösung.
      </p>

      {(
        <div className="stapel" style={{ gap: 10 }}>
          {(['ich', 'bruder'] as PersonTyp[]).map((p) => {
            const q = a.quellen.find((x) => x.person === p);
            return (
              <label key={p} className="feld">
                WebUntis-iCal-Link: {name(p)}
                <input type="url" value={urls[p]} onChange={(x) => setUrls({ ...urls, [p]: x.target.value })} placeholder="https://…webuntis.com/WebUntis/Ical.do?…" />
                {q?.zuletzt_importiert && <span className="hilfe">Zuletzt geladen: {new Date(q.zuletzt_importiert).toLocaleString('de-AT')} – wird täglich automatisch aktualisiert.</span>}
              </label>
            );
          })}
          <button className="knopf schwarz" style={{ alignSelf: 'flex-start' }} onClick={urlsSpeichern}>
            Speichern & jetzt laden
          </button>
        </div>
      )}

      <div className="reihe" style={{ gap: 8 }}>
        <span className="klein">.ics-Datei hochladen für</span>
        {(['ich', 'bruder'] as PersonTyp[]).map((p) => (
          <button
            key={p}
            className="knopf klein"
            onClick={() => {
              setDateiFuer(p);
              datei.current?.click();
            }}
          >
            {name(p)}
          </button>
        ))}
        <input
          ref={datei}
          type="file"
          accept=".ics,text/calendar"
          hidden
          onChange={async (x) => {
            const f = x.target.files?.[0];
            x.target.value = '';
            if (!f) return;
            const text = await f.text();
            const meldung = await aktion(() => icsDateiImportieren(be, snap, dateiFuer, text));
            if (meldung) toast(meldung);
          }}
        />
      </div>
      {a.quellen
        .filter((q) => q.import_bis)
        .map((q) => (
          <p key={q.person} className="klein leise" style={{ margin: 0 }}>
            {name(q.person)}: importierter Stundenplan gilt von {q.import_von!.split('-').reverse().join('.')} bis {q.import_bis!.split('-').reverse().join('.')}.
          </p>
        ))}

      <hr className="trenner" style={{ margin: '4px 0' }} />
      <h3 style={{ margin: 0 }}>Wochenplan (Unterrichtsende)</h3>
      <div className="tabelle-huelle">
        <table className="tabelle">
          <thead>
            <tr>
              <th>Tag</th>
              <th>Ich</th>
              <th>{e.bruder_name}</th>
            </tr>
          </thead>
          <tbody>
            {[1, 2, 3, 4, 5].map((wt) => (
              <tr key={wt}>
                <td>{wochentagName(wt)}</td>
                {(['ich', 'bruder'] as PersonTyp[]).map((p) => (
                  <td key={p}>
                    <input
                      type="time"
                      value={woche[p][wt]}
                      onChange={(x) => setWoche({ ...woche, [p]: { ...woche[p], [wt]: x.target.value } })}
                      aria-label={`${wochentagName(wt)} ${name(p)}`}
                      style={{ minHeight: 36, padding: '4px 8px' }}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button className="knopf schwarz" style={{ alignSelf: 'flex-start' }} onClick={wocheSpeichern}>
        Wochenplan speichern
      </button>
    </div>
  );
}

/** Profilbild des Fahrers – wird sofort gespeichert. */
function MeinProfil() {
  const { be, aktion } = useApp();
  const snap = useSnap();
  return (
    <div className="karte stapel">
      <h2 style={{ margin: 0 }}>Mein Profil</h2>
      <BildAuswahl
        bild={snap.meinBild}
        name={snap.ich.name}
        hinweis="Dein Bild auf dem Fahrersitz – wird sofort gespeichert."
        gewaehlt={(b) => aktion(async () => be.profilSpeichern({ profilbild_pfad: await be.bildHochladen(b, 'profil') }), 'Profilbild gespeichert')}
      />
      <Link href="/profil" className="klein">
        Name und weitere Angaben ändern →
      </Link>
    </div>
  );
}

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
function AutosKarte({ e, set }: { e: Einstellungen; set: <K extends keyof Einstellungen>(k: K, v: Einstellungen[K]) => void }) {
  const liste = autoListe(e);
  const std = standardAuto(e).id;
  const setListe = (l: Auto[]) => set('autos', l);
  return (
    <div className="karte stapel">
      <h2 style={{ margin: 0 }}>{liste.length > 1 ? 'Autos' : 'Auto'}</h2>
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
function Wegpunkte({ liste, setzen }: { liste: Ort[]; setzen: (l: Ort[]) => void }) {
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

export default function EinstellungenSeite() {
  const { be, aktion, neuLaden, toast } = useApp();
  const snap = useSnap();
  const [e, setE] = useState<Einstellungen>(snap.einstellungen!);
  const [bruderBild, setBruderBild] = useState<Blob | null>(null);
  const set = <K extends keyof Einstellungen>(k: K, v: Einstellungen[K]) => setE((x) => ({ ...x, [k]: v }));
  const setOrt = (prefix: 'heim' | 'schul' | 'standard_ziel', feld: 'heimadresse' | 'schuladresse' | 'standard_ziel', o: Ort | null) =>
    setE((x) => ({ ...x, [feld]: o?.label ?? '', [`${prefix}_lat`]: o?.lat ?? null, [`${prefix}_lng`]: o?.lng ?? null }));

  const alt = snap.einstellungen!;
  const patch = Object.fromEntries(Object.entries(e).filter(([k, v]) => alt[k as keyof Einstellungen] !== v && k !== 'id'));
  const ungueltig = Object.values(patch).some((v) => typeof v === 'number' && !Number.isFinite(v));

  const speichern = () =>
    aktion(async () => {
      const p: Partial<Einstellungen> = { ...patch };
      const autosGeaendert = 'autos' in p || 'standard_auto_id' in p;
      if (autosGeaendert) {
        // Liste speichern und das Standardauto zusätzlich in die bisherigen Felder schreiben
        const sa = standardAuto(e);
        p.autos = autoListe(e).map((x) => ({ ...x, name: x.name.trim() || 'Mein Auto' }));
        p.standard_auto_id = sa.id;
        p.plaetze_gesamt = sa.plaetze;
        p.auto_modell = sa.name.trim() || null;
        p.auto_farbe = sa.farbe;
      }
      if (bruderBild) p.bruder_bild_pfad = await be.bildHochladen(bruderBild, 'bruder');
      if (p.abfahrt_puffer_min != null) p.abfahrt_puffer_min = Math.min(5, Math.max(0, p.abfahrt_puffer_min));
      await be.aendern('einstellungen', { id: 1 }, p);
      // Neue Fristen für kommende Fahrten übernehmen
      if (p.buchungsschluss_min != null || p.stornoschluss_min != null) {
        for (const f of snap.fahrten.filter((x) => (x.status === 'geplant' || x.status === 'vorgeschlagen') && abfahrt(x) > new Date())) {
          await be.aendern('fahrt', { id: f.id }, fristen(f, e));
        }
      }
      // Autos: kommende Fahrten an ihr Auto anpassen (nur wenn alle Zusagen noch Platz haben)
      if (autosGeaendert) {
        const ids = new Set(autoListe(e).map((x) => x.id));
        const zuVoll: string[] = [];
        for (const f of snap.fahrten.filter((x) => (x.status === 'geplant' || x.status === 'vorgeschlagen') && abfahrt(x) > new Date())) {
          const fp: Partial<typeof f> = {};
          if (f.auto_id && !ids.has(f.auto_id)) fp.auto_id = null; // Auto wurde entfernt → Standardauto
          const auto = autoVon(e, { auto_id: fp.auto_id === null ? null : f.auto_id });
          if (f.plaetze_gesamt !== auto.plaetze) {
            const belegt = snap.buchungen.filter((b) => b.fahrt_id === f.id && belegtSitz(b)).length + (f.bruder_faehrt_mit ? 1 : 0);
            if (belegt > auto.plaetze) zuVoll.push(datumText(f.datum));
            else fp.plaetze_gesamt = auto.plaetze;
          }
          if (!Object.keys(fp).length) continue;
          await be.aendern('fahrt', { id: f.id }, fp);
          if (fp.plaetze_gesamt != null) await be.plaetzeAktualisieren(f.id);
        }
        if (zuVoll.length) setTimeout(() => toast(`Zu viele Zusagen für weniger Sitze – unverändert: ${zuVoll.join(', ')}`, true), 2500);
      }
      setBruderBild(null);
    }, 'Gespeichert').then(async () => {
      await neuLaden();
    });

  return (
    <div className="seite stapel">
      <h1>Einstellungen</h1>

      <MeinProfil />

      <div className="karte stapel">
        <h2 style={{ margin: 0 }}>Orte</h2>
        <label className="feld">
          Schuladresse (Start)
          <AdressSuche wert={ort(e.schuladresse, e.schul_lat, e.schul_lng)} aendern={(o) => setOrt('schul', 'schuladresse', o)} />
        </label>
        <label className="feld">
          Meine Heimadresse (Ende jeder Fahrt)
          <AdressSuche wert={ort(e.heimadresse, e.heim_lat, e.heim_lng)} aendern={(o) => setOrt('heim', 'heimadresse', o)} />
        </label>
        <Wegpunkte liste={e.wegpunkte ?? []} setzen={(l) => set('wegpunkte', l)} />
        <label className="feld">
          Treffpunkt
          <input type="text" value={e.treffpunkt} onChange={(x) => set('treffpunkt', x.target.value)} maxLength={100} />
        </label>
        <label className="feld">
          Standardziel
          <AdressSuche wert={ort(e.standard_ziel, e.standard_ziel_lat, e.standard_ziel_lng)} aendern={(o) => setOrt('standard_ziel', 'standard_ziel', o)} platzhalter="Bahnhof Marchtrenk" />
        </label>
      </div>

      <div className="karte stapel">
        <h2 style={{ margin: 0 }}>Pause</h2>
        <span className="klein leise">In dieser Zeit schlägt die App keine Fahrten vor, z. B. in den Ferien. Bereits geplante Fahrten bleiben.</span>
        <div className="raster-2">
          <label className="feld">
            Keine Vorschläge ab
            <input type="date" value={e.pause_von ?? ''} onChange={(x) => set('pause_von', x.target.value || null)} />
          </label>
          <label className="feld">
            bis einschließlich
            <input type="date" value={e.pause_bis ?? ''} min={e.pause_von ?? undefined} onChange={(x) => set('pause_bis', x.target.value || null)} />
            <span className="klein leise">leer = bis auf Weiteres</span>
          </label>
        </div>
        {(e.pause_von || e.pause_bis) && (
          <button type="button" className="knopf leer klein" style={{ alignSelf: 'flex-start' }} onClick={() => { set('pause_von', null); set('pause_bis', null); }}>
            Pause beenden
          </button>
        )}
      </div>

      <AutosKarte e={e} set={set} />

      <div className="karte stapel">
        <h2 style={{ margin: 0 }}>Kosten</h2>
        <div className="raster-2">
          <Zahl label="Verbrauch" einheit="l/100 km" schritt={0.1} wert={e.standard_verbrauch} setzen={(n) => set('standard_verbrauch', n)} />
          <Zahl label="Spritpreis" einheit="€/l" schritt={0.01} wert={e.standard_spritpreis} setzen={(n) => set('standard_spritpreis', n)} />
        </div>
        <label className="haken">
          <input type="checkbox" checked={e.verschleiss_aktiv} onChange={(x) => set('verschleiss_aktiv', x.target.checked)} />
          <span>Kilometerpauschale für Verschleiß dazurechnen</span>
        </label>
        {e.verschleiss_aktiv && <Zahl label="Verschleiß" einheit="€/km" schritt={0.01} wert={e.verschleiss_eur_km} setzen={(n) => set('verschleiss_eur_km', n)} />}
        <div className="raster-2">
          <Zahl label="Clever Energy" einheit="€ + Pfand" schritt={0.01} wert={e.preis_clever_eur} setzen={(n) => set('preis_clever_eur', n)} />
          <Zahl label="Red Bull Edition" einheit="€ + Pfand" schritt={0.01} wert={e.preis_red_bull_eur} setzen={(n) => set('preis_red_bull_eur', n)} />
          <Zahl label="Pfand pro Dose" einheit="€" schritt={0.01} wert={e.pfand_eur} setzen={(n) => set('pfand_eur', n)} />
        </div>
        <p className="klein leise" style={{ margin: 0 }}>Jede Fahrt speichert die Werte, die zum Zeitpunkt der Fahrt galten – alte Statistiken bleiben richtig.</p>
      </div>

      <div className="karte stapel">
        <h2 style={{ margin: 0 }}>Regeln</h2>
        <div className="raster-2">
          <Zahl label="Maximaler Umweg" einheit="km" schritt={0.5} wert={e.max_umweg_km} setzen={(n) => set('max_umweg_km', n)} />
          <Zahl label="Abfahrt nach Unterrichtsende" einheit="Min" max={5} wert={e.abfahrt_puffer_min} setzen={(n) => set('abfahrt_puffer_min', n)} hilfe="höchstens 5" />
          <Zahl label="Buchungsschluss" einheit="Min vorher" wert={e.buchungsschluss_min} setzen={(n) => set('buchungsschluss_min', n)} />
          <Zahl label="Stornoschluss" einheit="Min vorher" wert={e.stornoschluss_min} setzen={(n) => set('stornoschluss_min', n)} />
          <Zahl label="„Kurzfristig abgesagt“ unter" einheit="Min" wert={e.kurzfristig_grenze_min} setzen={(n) => set('kurzfristig_grenze_min', n)} />
        </div>
        <label className="feld">
          Ranglisten-Punkte: {e.gewicht_zuverlaessigkeit} % Zuverlässigkeit + {e.gewicht_bewertung} % Bewertung
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={e.gewicht_zuverlaessigkeit}
            onChange={(x) => setE((y) => ({ ...y, gewicht_zuverlaessigkeit: Number(x.target.value), gewicht_bewertung: 100 - Number(x.target.value) }))}
            style={{ accentColor: 'var(--rot)' }}
          />
          <span className="hilfe">Bestimmt die Reihenfolge der Warteliste.</span>
        </label>
      </div>

      <div className="karte stapel">
        <h2 style={{ margin: 0 }}>Bruder</h2>
        <div className="raster-2">
          <label className="feld">
            Name
            <input type="text" value={e.bruder_name} onChange={(x) => set('bruder_name', x.target.value)} maxLength={30} />
          </label>
          <Zahl label="Zeitfenster um die Abfahrt" einheit="± Min" wert={e.bruder_zeitfenster_min} setzen={(n) => set('bruder_zeitfenster_min', n)} />
        </div>
        <BildAuswahl bild={snap.bruderBild} name={e.bruder_name} gewaehlt={(b) => setBruderBild(b)} hinweis="Sitzt im Sitzplan fest auf dem Beifahrersitz." />
      </div>

      <div style={{ position: 'sticky', bottom: 'calc(80px + env(safe-area-inset-bottom))', zIndex: 5 }}>
        <button className="knopf rot breit" disabled={(!Object.keys(patch).length && !bruderBild) || ungueltig} onClick={speichern}>
          Einstellungen speichern
        </button>
      </div>

      <Stundenplan />
      <button className="knopf leer" onClick={() => aktion(() => synchronisieren(be, snap, true), 'Fahrtvorschläge aktualisiert')}>
        Fahrtvorschläge jetzt neu berechnen
      </button>
    </div>
  );
}
