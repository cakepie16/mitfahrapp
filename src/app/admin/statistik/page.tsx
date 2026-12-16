'use client';

import { useMemo, useState } from 'react';
import { useApp, useSnap } from '@/components/AppContext';
import { DosenRechnung, Kachel, LinienDiagramm, MAX_LINIEN, SERIEN_FARBEN, ZeitraumAuswahl, useZeitraum } from '@/components/Statistik';
import { Sterne } from '@/components/Ui';
import { IconDownload } from '@/components/Icons';
import { zeitraumGrenzen, raster } from '@/lib/zeitraum';
import { csv, diagrammReihen, gesamtUebersicht, KENNZAHL_NAMEN, mitfahrerDesMonats, mitfahrerZeilen, type Kennzahl, type MitfahrerZeile } from '@/lib/stats';
import { dauerText, euro, km, ranglistenPunkte } from '@/lib/logic';
import { fahrerName } from '@/lib/fahrer';

type Spalte = keyof MitfahrerZeile;
const SPALTEN: { key: Spalte; text: string; zahl?: boolean }[] = [
  { key: 'name', text: 'Name' },
  { key: 'sterne', text: 'Bewertung' },
  { key: 'zuverlaessigkeit', text: 'Zuverl. / Punkte', zahl: true },
  { key: 'mitfahrten', text: 'Mitfahrten', zahl: true },
  { key: 'nichtErschienen', text: 'Nicht ersch.', zahl: true },
  { key: 'kurzfristig', text: 'Kurzfr. abges.', zahl: true },
  { key: 'absagen', text: 'Absagen (Ø Min. vorher)', zahl: true },
  { key: 'umwegKm', text: 'Umweg ges.', zahl: true },
  { key: 'kosten', text: 'Extrakosten', zahl: true },
  { key: 'umwegSchnitt', text: 'Ø Umweg', zahl: true },
  { key: 'letzteFahrt', text: 'Letzte Fahrt' },
];

export default function AdminStatistik() {
  const { be, aktion } = useApp();
  const snap = useSnap();
  const e = snap.einstellungen!;
  const a = snap.admin!;
  const [z, setZ] = useZeitraum();
  const [sort, setSort] = useState<{ key: Spalte; ab: boolean }>({ key: 'mitfahrten', ab: true });
  const [kennzahl, setKennzahl] = useState<Kennzahl>('mitfahrten');
  const [auswahl, setAuswahl] = useState<string[] | null>(null);
  const [filterOffen, setFilterOffen] = useState(false);

  // Wessen Fahrten zählen: meine (Standard), die eines anderen Fahrers oder alle
  const [wer, setWer] = useState<string>('ich');
  const andereFahrer = [...new Set(snap.fahrten.map((f) => f.fahrer_id).filter((x): x is string => !!x))];
  const fahrten = snap.fahrten.filter((f) => (wer === 'alle' ? true : wer === 'ich' ? !f.fahrer_id : f.fahrer_id === wer));
  const g = zeitraumGrenzen(z, new Date(), fahrten[0]?.datum ?? snap.fahrten[0]?.datum);
  const basis = { fahrten, buchungen: snap.buchungen, von: g.von, bis: g.bis };
  const fahrtDatum = new Map(fahrten.map((f) => [f.id, f.datum]));
  const fahrtBew = snap.fahrtBewertungen.filter((b) => {
    const d = fahrtDatum.get(b.fahrt_id);
    return !!d && (!g.von || d >= g.von) && (!g.bis || d <= g.bis);
  });
  const fahrtSchnitt = fahrtBew.length ? fahrtBew.reduce((x, b) => x + b.sterne, 0) / fahrtBew.length : null;
  const mitfahrer = a.profile.filter((p) => p.rolle === 'mitfahrer' && p.status !== 'wartend' && p.status !== 'abgelehnt');
  const heimweg = (id: string | null) => a.profile.find((p) => p.id === id)?.heimweg_min_ohne_auto ?? null;

  const zeilen = mitfahrerZeilen(basis, a.profile, (id) => a.bewertungen[id]?.sterne ?? null, (zuv, st) => ranglistenPunkte(zuv, st, e));
  const sortiert = [...zeilen].sort((x, y) => {
    const va = x[sort.key] ?? -Infinity;
    const vb = y[sort.key] ?? -Infinity;
    const c = typeof va === 'string' && typeof vb === 'string' ? va.localeCompare(vb) : (va as number) - (vb as number);
    return sort.ab ? -c : c;
  });
  const gesamt = gesamtUebersicht(basis, heimweg);
  const dieserMonat = mitfahrerDesMonats(fahrten, snap.buchungen, a.profile);

  // Farbe hängt fest an der Person (Reihenfolge der Anmeldung), nicht am Rang
  const farbIndex = useMemo(() => new Map(mitfahrer.map((p, i) => [p.id, i])), [mitfahrer]);
  const farbe = (id: string) => {
    const i = farbIndex.get(id) ?? 99;
    return i < SERIEN_FARBEN.length ? SERIEN_FARBEN[i] : '#8a8c92';
  };
  const standard = [...zeilen].sort((x, y) => y.mitfahrten - x.mitfahrten).slice(0, MAX_LINIEN).map((x) => x.id);
  const gewaehlt = auswahl ?? standard;
  const r = raster(g.von, g.bis);
  const diagramm = diagrammReihen(
    basis,
    mitfahrer.filter((p) => gewaehlt.includes(p.id)).map((p) => ({ id: p.id, name: p.name ?? '?', heimweg: p.heimweg_min_ohne_auto })),
    kennzahl,
    r,
  );
  const einheit = (x: number) => (kennzahl === 'kosten' ? euro(x) : kennzahl === 'umweg' ? km(x) : kennzahl === 'gespart' ? `${Math.round(x)} Min` : `${x}`);

  const exportieren = () => {
    const text = csv([
      ['Name', 'Sterne', 'Zuverlässigkeit %', 'Punkte', 'Mitfahrten', 'Nicht erschienen', 'Kurzfristig abgesagt', 'Absagen gesamt', 'Ø Minuten vor Abfahrt', 'Umweg km', 'Extrakosten €', 'Ø Umweg km', 'Letzte Fahrt', 'Gesparte Zeit Min'],
      ...sortiert.map((x) => [x.name, x.sterne, x.zuverlaessigkeit, x.punkte, x.mitfahrten, x.nichtErschienen, x.kurzfristig, x.absagen, x.absageMinutenSchnitt == null ? null : Math.round(x.absageMinutenSchnitt), Math.round(x.umwegKm * 10) / 10, Math.round(x.kosten * 100) / 100, Math.round(x.umwegSchnitt * 10) / 10, x.letzteFahrt, Math.round(x.gespartMin)]),
    ]);
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `mitfahr-statistik_${g.von}_${g.bis}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const zelle = (x: MitfahrerZeile, k: Spalte) => {
    switch (k) {
      case 'name':
        return x.name;
      case 'sterne':
        return <Sterne wert={x.sterne} groesse={15} aendern={(n) => aktion(() => be.einfuegen('bewertung', { user_id: x.id, sterne: n, notiz: a.bewertungen[x.id]?.notiz ?? null, geaendert_am: new Date().toISOString() }))} />;
      case 'zuverlaessigkeit':
        return `${x.zuverlaessigkeit} % / ${x.punkte}`;
      case 'absagen':
        return `${x.absagen}${x.absageMinutenSchnitt != null ? ` (${Math.round(x.absageMinutenSchnitt)})` : ''}`;
      case 'umwegKm':
        return km(x.umwegKm);
      case 'kosten':
        return euro(x.kosten);
      case 'umwegSchnitt':
        return km(x.umwegSchnitt);
      case 'letzteFahrt':
        return x.letzteFahrt ? x.letzteFahrt.split('-').reverse().join('.') : '–';
      default:
        return String(x[k]);
    }
  };

  return (
    <div className="seite stapel">
      <div className="seite-titel">
        <h1>Statistik</h1>
        <ZeitraumAuswahl wert={z} aendern={setZ} />
      </div>
      {andereFahrer.length > 0 && (
        <label className="feld" style={{ maxWidth: 320 }}>
          Fahrten von
          <select value={wer} onChange={(x) => setWer(x.target.value)}>
            <option value="ich">mir</option>
            {andereFahrer.map((id) => (
              <option key={id} value={id}>
                {fahrerName(snap, { fahrer_id: id })}
              </option>
            ))}
            <option value="alle">allen Fahrern</option>
          </select>
        </label>
      )}

      <div className="raster-2">
        <Kachel zahl={gesamt.fahrten} was="Fahrten" />
        <Kachel zahl={gesamt.mitfahrten} was="Mitfahrten" />
        <Kachel zahl={gesamt.fahrtenMitBruder} was={`Fahrten mit ${e.bruder_name}`} />
        <Kachel zahl={km(gesamt.umwegKm)} was="Gesamtumweg" />
        <Kachel zahl={euro(gesamt.kosten)} was="Extrakosten" />
        <Kachel zahl={gesamt.auslastung.toLocaleString('de-AT', { maximumFractionDigits: 1 })} was="belegte Plätze pro Fahrt (Ø)" />
        <Kachel
          zahl={fahrtSchnitt == null ? '–' : `★ ${fahrtSchnitt.toLocaleString('de-AT', { maximumFractionDigits: 1 })}`}
          was={fahrtBew.length ? `Bewertung deiner Fahrten (${fahrtBew.length}×)` : 'noch keine Fahrt-Bewertungen'}
        />
      </div>

      <div className="karte">
        <div className="reihe-zwischen">
          <div>
            <div className="klein leise">Gesparte Zeit aller Mitfahrer {g.text}</div>
            <div className="fett" style={{ fontSize: '1.2rem' }}>{gesamt.gespartMin > 0 ? dauerText(gesamt.gespartMin) : '–'}</div>
          </div>
          <div>
            <div className="klein leise">Mitfahrer des Monats</div>
            <div className="fett" style={{ fontSize: '1.2rem' }}>{dieserMonat ? `${dieserMonat.name.split(' ')[0]} (${dieserMonat.fahrten}×)` : 'noch offen'}</div>
          </div>
        </div>
      </div>

      <div className="karte weiss stapel">
        <div className="reihe-zwischen">
          <h3 style={{ margin: 0 }}>{KENNZAHL_NAMEN[kennzahl]} pro {r === 'tag' ? 'Tag' : r === 'woche' ? 'Woche' : 'Monat'}</h3>
        </div>
        <div className="reihe" style={{ gap: 8 }}>
          <div style={{ position: 'relative' }}>
            <button className="knopf klein" onClick={() => setFilterOffen(!filterOffen)} aria-expanded={filterOffen}>
              {auswahl == null ? 'Personen: Top ' + Math.min(MAX_LINIEN, mitfahrer.length) : `Personen: ${gewaehlt.length}`} ▾
            </button>
            {filterOffen && (
              <div className="kachel stapel" style={{ position: 'absolute', zIndex: 20, top: '110%', left: 0, minWidth: 220, gap: 6, boxShadow: 'var(--schatten)' }}>
                <label className="haken">
                  <input
                    type="checkbox"
                    checked={gewaehlt.length === Math.min(mitfahrer.length, MAX_LINIEN) && auswahl != null}
                    onChange={() => setAuswahl(mitfahrer.slice(0, MAX_LINIEN).map((p) => p.id))}
                  />
                  Alle{mitfahrer.length > MAX_LINIEN ? ` (max. ${MAX_LINIEN})` : ''}
                </label>
                {mitfahrer.map((p) => {
                  const an = gewaehlt.includes(p.id);
                  return (
                    <label key={p.id} className="haken">
                      <input
                        type="checkbox"
                        checked={an}
                        disabled={!an && gewaehlt.length >= MAX_LINIEN}
                        onChange={() => setAuswahl(an ? gewaehlt.filter((x) => x !== p.id) : [...gewaehlt, p.id])}
                      />
                      <span style={{ width: 12, height: 3, background: farbe(p.id), borderRadius: 2, marginTop: 10 }} />
                      {p.name}
                    </label>
                  );
                })}
                <button className="knopf klein" onClick={() => setFilterOffen(false)}>
                  Fertig
                </button>
              </div>
            )}
          </div>
          <select value={kennzahl} onChange={(x) => setKennzahl(x.target.value as Kennzahl)} style={{ width: 'auto' }} aria-label="Wert">
            {(Object.keys(KENNZAHL_NAMEN) as Kennzahl[]).map((k) => (
              <option key={k} value={k}>
                {KENNZAHL_NAMEN[k]}
              </option>
            ))}
          </select>
        </div>
        <LinienDiagramm felder={diagramm.felder} reihen={diagramm.reihen} farbe={farbe} r={r} einheit={einheit} />
      </div>

      <div className="stapel" style={{ gap: 8 }}>
        <div className="reihe-zwischen">
          <h3 style={{ margin: 0 }}>Pro Mitfahrer</h3>
          <button className="knopf klein" onClick={exportieren}>
            <IconDownload /> CSV
          </button>
        </div>
        <div className="tabelle-huelle">
          <table className="tabelle">
            <thead>
              <tr>
                {SPALTEN.map((s) => (
                  <th key={s.key} className={s.zahl ? 'zahl' : undefined} aria-sort={sort.key === s.key ? (sort.ab ? 'descending' : 'ascending') : undefined}>
                    <button onClick={() => setSort({ key: s.key, ab: sort.key === s.key ? !sort.ab : true })}>
                      {s.text}
                      {sort.key === s.key ? (sort.ab ? ' ↓' : ' ↑') : ''}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sortiert.map((x) => (
                <tr key={x.id}>
                  {SPALTEN.map((s) => (
                    <td key={s.key} className={s.zahl ? 'zahl' : undefined}>
                      {zelle(x, s.key)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <DosenRechnung eur={gesamt.kosten} e={e} wer="Alle Fahrten" zeitraumText={g.text} ca={false} />
    </div>
  );
}
