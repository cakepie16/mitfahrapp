'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useApp, useSnap } from '@/components/AppContext';
import { AdminFahrtKarte, BruderKonfliktDialog } from '@/components/AdminFahrt';
import { Leer } from '@/components/Ui';
import { AutoSeite } from '@/components/Auto';
import { standardAuto } from '@/lib/auto';
import { stundenplanHinweise } from '@/lib/admin';
import { abfahrt, addMin, datumText, hhmm } from '@/lib/logic';
import { fahrtBestaetigen, fahrtVerwerfen } from '@/lib/admin';
import type { Fahrt } from '@/lib/types';

export default function AdminStart() {
  const { be, aktion, jetzt } = useApp();
  const snap = useSnap();
  const e = snap.einstellungen!;
  const heute = new Date().toLocaleDateString('sv-SE', { timeZone: 'Europe/Vienna' });
  const [konflikt, setKonflikt] = useState<Fahrt | null>(null);
  const kommende = snap.fahrten.filter((f) => !f.fahrer_id && addMin(abfahrt(f), 30) > jetzt); // nur meine eigenen Fahrten
  const naechste = kommende.find((f) => f.status === 'geplant');
  const vorschlaege = kommende.filter((f) => f.status === 'vorgeschlagen');
  const anderemitAnfragen = kommende.filter(
    (f) => f.status === 'geplant' && f.id !== naechste?.id && snap.buchungen.some((b) => b.fahrt_id === f.id && b.status === 'ausstehend'),
  );
  const hinweise = stundenplanHinweise(snap);
  const wartend = snap.admin!.profile.filter((p) => p.status === 'wartend' && p.datenschutz_zugestimmt_am);
  const neueFahrer = snap.fahrer.filter((x) => x.status === 'beantragt');
  const fehlt = [
    !e.schul_lat && 'Schuladresse',
    !e.heim_lat && 'Heimadresse',
    !snap.admin!.stundenplan.length && !snap.admin!.quellen.some((q) => q.import_bis) && 'Stundenplan',
    !snap.ich.profilbild_pfad && 'dein Profilbild',
  ].filter(Boolean) as string[];

  return (
    <div className="seite stapel">
      <div className="seite-titel">
        <h1>Hallo {snap.ich.name?.split(' ')[0] ?? 'Chef'}!</h1>
        <span className="leise klein">{datumText(new Date().toISOString().slice(0, 10), undefined, true)}</span>
      </div>

      {fehlt.length > 0 && (
        <div className="karte hinweis">
          <strong>Noch einrichten:</strong> {fehlt.join(', ')}.{' '}
          <Link href="/admin/einstellungen" className="fett">
            Jetzt erledigen →
          </Link>
        </div>
      )}

      {e.pause_von && (!e.pause_bis || e.pause_bis >= heute) && (
        <div className="karte">
          ⏸ Pause {e.pause_von > heute ? `ab ${datumText(e.pause_von)}` : 'aktiv'}
          {e.pause_bis ? ` bis ${datumText(e.pause_bis)}` : ' bis auf Weiteres'} – keine neuen Vorschläge.{' '}
          <Link href="/admin/einstellungen" className="fett">
            Ändern →
          </Link>
        </div>
      )}

      {wartend.length > 0 && (
        <Link href="/admin/mitfahrer" className="karte hinweis reihe-zwischen" style={{ textDecoration: 'none' }}>
          <span>
            <strong>{wartend.length}</strong> {wartend.length === 1 ? 'neues Konto wartet' : 'neue Konten warten'} auf Freischaltung
          </span>
          <span className="fett">Ansehen →</span>
        </Link>
      )}

      {neueFahrer.length > 0 && (
        <Link href="/admin/mitfahrer" className="karte hinweis reihe-zwischen" style={{ textDecoration: 'none' }}>
          <span>
            <strong>{neueFahrer.length}</strong> {neueFahrer.length === 1 ? 'Person möchte' : 'Personen möchten'} Fahrer werden
          </span>
          <span className="fett">Ansehen →</span>
        </Link>
      )}

      {hinweise.map((h) => {
        const f = snap.fahrten.find((x) => x.id === h.fahrtId)!;
        return (
          <div key={h.fahrtId + h.text} className="karte hinweis stapel" style={{ gap: 8 }}>
            <div>
              <strong>{datumText(f.datum, undefined, true)}, {hhmm(f.abfahrtszeit)}:</strong> {h.text}
            </div>
            {h.bruderKonflikt && (
              <button className="knopf klein" style={{ alignSelf: 'flex-start' }} onClick={() => setKonflikt(f)}>
                Entscheiden
              </button>
            )}
          </div>
        );
      })}

      <h2 style={{ margin: '6px 0 0' }}>Nächste Fahrt</h2>
      {naechste ? (
        <AdminFahrtKarte f={naechste} />
      ) : (
        <Leer bild={<div style={{ maxWidth: 200, margin: '0 auto' }}><AutoSeite raederDrehen={false} farbe={standardAuto(e).farbe} /></div>} titel="Keine Fahrt geplant" text="Bestätige einen Vorschlag oder lege eine Fahrt an.">
          <Link className="knopf" href="/admin/fahrten">
            Zu den Fahrten
          </Link>
        </Leer>
      )}

      {vorschlaege.length > 0 && (
        <div className="karte stapel" style={{ gap: 8 }}>
          <h2 style={{ margin: 0 }}>Vorgeschlagene Fahrten</h2>
          <p className="klein leise" style={{ margin: 0 }}>Aus deinem Stundenplan. Mit einem Tipp bestätigen – dann können alle buchen.</p>
          {vorschlaege.slice(0, 3).map((f) => (
            <div key={f.id} className="reihe-zwischen kachel" style={{ padding: '8px 12px' }}>
              <span>
                <strong>{datumText(f.datum, undefined, true)}</strong> · {hhmm(f.abfahrtszeit)}
                {f.bruder_faehrt_mit && <span className="leise klein"> · mit {e.bruder_name}</span>}
              </span>
              <span className="reihe" style={{ gap: 4 }}>
                <button className="knopf leer klein" onClick={() => aktion(() => fahrtVerwerfen(be, f))} aria-label="Verwerfen">
                  ✕
                </button>
                <button className="knopf rot klein" onClick={() => aktion(() => fahrtBestaetigen(be, snap, f), 'Bestätigt')}>
                  Bestätigen
                </button>
              </span>
            </div>
          ))}
          {vorschlaege.length > 1 && (
            <button className="knopf klein" style={{ alignSelf: 'flex-start' }} onClick={() => aktion(async () => { for (const f of vorschlaege) await fahrtBestaetigen(be, snap, f); }, 'Alle bestätigt')}>
              Alle {vorschlaege.length} bestätigen
            </button>
          )}
        </div>
      )}

      {anderemitAnfragen.length > 0 && (
        <>
          <h2 style={{ margin: '6px 0 0' }}>Weitere offene Anfragen</h2>
          {anderemitAnfragen.map((f) => (
            <AdminFahrtKarte key={f.id} f={f} />
          ))}
        </>
      )}
      {konflikt && <BruderKonfliktDialog f={konflikt} manuell={false} schliessen={() => setKonflikt(null)} />}
    </div>
  );
}
