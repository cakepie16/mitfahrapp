'use client';

import { useSnap } from '@/components/AppContext';
import { Kachel, ZeitraumAuswahl, useZeitraum } from '@/components/Statistik';
import { Leer } from '@/components/Ui';
import { zeitraumGrenzen } from '@/lib/zeitraum';
import { gesamtUebersicht, mitfahrerZeilen } from '@/lib/stats';
import { euro, km } from '@/lib/logic';
import { binFahrer } from '@/lib/fahrer';
import type { Profil } from '@/lib/types';

/** Statistik für Fahrer: nur die eigenen Fahrten und deren Mitfahrer. */
export default function FahrerStatistik() {
  const snap = useSnap();
  const [z, setZ] = useZeitraum();
  if (!binFahrer(snap)) return <Leer titel="Nur für Fahrer" text="Melde dich unter Profil als Fahrer an." />;
  const fahrten = snap.fahrten.filter((f) => f.fahrer_id === snap.ich.id);
  const ids = new Set(fahrten.map((f) => f.id));
  const buchungen = snap.buchungen.filter((b) => ids.has(b.fahrt_id));
  const g = zeitraumGrenzen(z, new Date(), fahrten[0]?.datum);
  const basis = { fahrten, buchungen, von: g.von, bis: g.bis };
  const gesamt = gesamtUebersicht(basis, () => null);
  const fahrtDatum = new Map(fahrten.map((f) => [f.id, f.datum]));
  const bew = snap.fahrtBewertungen.filter((b) => {
    const d = fahrtDatum.get(b.fahrt_id);
    return !!d && (!g.von || d >= g.von) && (!g.bis || d <= g.bis);
  });
  const schnitt = bew.length ? bew.reduce((x, b) => x + b.sterne, 0) / bew.length : null;
  // Mitfahrer aus den eigenen Buchungen (Fahrer sehen keine Profile, nur Name und Bild)
  const personen = [...new Set(buchungen.map((b) => b.user_id).filter((x): x is string => !!x))].map(
    (id) => ({ id, name: snap.personen[id]?.name ?? 'Gelöschtes Konto', email: '', rolle: 'mitfahrer', status: 'freigeschaltet', heimweg_min_ohne_auto: null }) as unknown as Profil,
  );
  const zeilen = mitfahrerZeilen(basis, personen, () => null, (zuv) => zuv)
    .filter((x) => x.mitfahrten > 0)
    .sort((a, b) => b.mitfahrten - a.mitfahrten);

  return (
    <div className="seite stapel">
      <div className="seite-titel">
        <h1>Meine Statistik</h1>
        <ZeitraumAuswahl wert={z} aendern={setZ} />
      </div>
      <div className="raster-2">
        <Kachel zahl={gesamt.fahrten} was="Fahrten" />
        <Kachel zahl={gesamt.mitfahrten} was="Mitfahrten" />
        <Kachel zahl={km(gesamt.umwegKm)} was="Gesamtumweg" />
        <Kachel zahl={euro(gesamt.kosten)} was="Extrakosten" />
        <Kachel zahl={gesamt.auslastung.toLocaleString('de-AT', { maximumFractionDigits: 1 })} was="belegte Plätze pro Fahrt (Ø)" />
        <Kachel
          zahl={schnitt == null ? '–' : `★ ${schnitt.toLocaleString('de-AT', { maximumFractionDigits: 1 })}`}
          was={bew.length ? `Bewertung deiner Fahrten (${bew.length}×)` : 'noch keine Bewertungen'}
        />
      </div>
      <div className="karte weiss stapel">
        <h3 style={{ margin: 0 }}>Deine Mitfahrer {g.text}</h3>
        {zeilen.length === 0 && <p className="leise" style={{ margin: 0 }}>Noch niemand mitgefahren.</p>}
        {zeilen.length > 0 && (
          <div className="tabelle-huelle">
            <table className="tabelle">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Mitfahrten</th>
                  <th>Umweg ges.</th>
                  <th>Extrakosten</th>
                  <th>Letzte Fahrt</th>
                </tr>
              </thead>
              <tbody>
                {zeilen.map((x) => (
                  <tr key={x.id}>
                    <td>{x.name}</td>
                    <td>{x.mitfahrten}</td>
                    <td>{km(x.umwegKm)}</td>
                    <td>{euro(x.kosten)}</td>
                    <td>{x.letzteFahrt ? x.letzteFahrt.split('-').reverse().join('.') : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
