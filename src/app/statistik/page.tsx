'use client';

import { useState } from 'react';
import { useSnap } from '@/components/AppContext';
import { Dialog } from '@/components/Ui';
import { FahrtFotos, kannFotoHochladen } from '@/components/FahrtFotos';
import type { Fahrt } from '@/lib/types';
import { DosenRechnung, Kachel, ZeitraumAuswahl, useZeitraum } from '@/components/Statistik';
import { zeitraumGrenzen } from '@/lib/zeitraum';
import { eigeneStatistik, kmVergleich } from '@/lib/stats';
import { datumText, dauerText, euro, km, zuverlaessigkeit } from '@/lib/logic';
import Link from 'next/link';

export default function EigeneStatistikSeite() {
  const [fotoFahrt, setFotoFahrt] = useState<Fahrt | null>(null);
  const snap = useSnap();
  const [z, setZ] = useZeitraum();
  const erstes = snap.fahrten[0]?.datum;
  const g = zeitraumGrenzen(z, new Date(), erstes);
  const s = eigeneStatistik({ fahrten: snap.fahrten, buchungen: snap.buchungen, von: g.von, bis: g.bis }, snap.ich);
  const datum = (id: string) => snap.fahrten.find((f) => f.id === id)?.datum;
  const zuv = zuverlaessigkeit(snap.buchungen.filter((b) => b.user_id === snap.ich.id), datum, new Date());
  const vergleich = kmVergleich(s.gemeinsamKm);

  return (
    <div className="seite stapel">
      <div className="seite-titel">
        <h1>Deine Statistik</h1>
        <ZeitraumAuswahl wert={z} aendern={setZ} />
      </div>

      <div className="raster-2">
        <Kachel zahl={s.mitfahrten} was="Mitfahrten" />
        <Kachel zahl={km(s.umwegKm)} was="Umweg gesamt" />
        <Kachel zahl={euro(s.kostenGerundet, true)} was="ungefähre Extrakosten" />
        <Kachel zahl={`${zuv} %`} was="deine Zuverlässigkeit (3 Monate)" />
      </div>

      <div className="karte">
        {snap.ich.heimweg_min_ohne_auto ? (
          <h2 style={{ margin: 0 }}>
            {s.gespartMin > 0 ? `Du hast dir ${g.text} schon ${dauerText(s.gespartMin)} Heimweg gespart.` : 'Noch keine Zeit gespart – das ändert sich bei der nächsten Fahrt!'}
          </h2>
        ) : (
          <p style={{ margin: 0 }}>
            Wie viel Zeit sparst du dir? Trag im <Link href="/profil">Profil</Link> ein, wie lange du ohne Auto heim brauchst.
          </p>
        )}
      </div>

      <div className="raster-2">
        <Kachel zahl={km(s.gemeinsamKm, 0)} was={vergleich ? `gemeinsam gefahren – ${vergleich}!` : 'gemeinsam gefahren'} />
        <Kachel zahl={s.lieblingsSitz ?? '–'} was="dein Stammplatz" />
        <Kachel zahl={s.laengsteSerie} was="längste Serie an Mitfahrten" />
      </div>

      <DosenRechnung eur={s.kostenGerundet} e={snap.einstellungen!} wer="Deine Fahrten" zeitraumText={g.text} ca />

      <div className="karte weiss">
        <h3>Deine Fahrten</h3>
        {s.liste.length === 0 ? (
          <p className="leise" style={{ margin: 0 }}>In diesem Zeitraum bist du noch nicht mitgefahren.</p>
        ) : (
          <div className="tabelle-huelle">
            <table className="tabelle">
              <thead>
                <tr>
                  <th>Datum</th>
                  <th className="zahl">ungefähre Kosten</th>
                  <th className="zahl">Fotos</th>
                </tr>
              </thead>
              <tbody>
                {s.liste.map((x) => (
                  <tr key={x.fahrtId}>
                    <td>{datumText(x.datum, undefined, true)} {x.datum.slice(0, 4)}</td>
                    <td className="zahl">{x.kosten < 0.05 ? 'fast nix' : euro(Math.round(x.kosten * 10) / 10, true)}</td>
                    <td className="zahl">
                      {(() => {
                        const f = snap.fahrten.find((y) => y.id === x.fahrtId);
                        const n = snap.fahrtBilder.filter((b) => b.fahrt_id === x.fahrtId).length;
                        if (!f || (!n && !kannFotoHochladen(snap, f))) return n || '–';
                        return (
                          <button type="button" className="knopf leer klein" onClick={() => setFotoFahrt(f)} aria-label="Fotos der Fahrt">
                            📷 {n || '+'}
                          </button>
                        );
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="klein leise" style={{ margin: '8px 0 0' }}>Nur eine Schätzung zur Info – es gibt keine Abrechnung und niemand muss etwas zahlen.</p>
      </div>
      <Dialog offen={!!fotoFahrt} schliessen={() => setFotoFahrt(null)} titel="Fotos von der Fahrt">
        {fotoFahrt && <FahrtFotos f={fotoFahrt} />}
      </Dialog>
    </div>
  );
}
