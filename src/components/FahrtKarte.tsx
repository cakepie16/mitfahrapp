'use client';

import { useState } from 'react';
import type { Buchung, BuchungStatus, Fahrt, Sitz, Snapshot } from '@/lib/types';
import {
  sitzeFuer,
  abfahrt,
  binBeimAutoMoeglich,
  buchbar,
  datumText,
  freiePlaetze,
  hhmm,
  istAktiv,
  minutenBis,
  sitzbelegung,
  vorname,
  zurueckziehbar,
} from '@/lib/logic';
import { useApp, useSnap } from './AppContext';
import { autoNameZeigen, autoVon } from '@/lib/auto';
import { fahrerName, fahrtEinstellungen, hatEigenenStart } from '@/lib/fahrer';
import { Sitzplan, type SitzPerson } from './Sitzplan';
import { FahrtFotos } from './FahrtFotos';
import { Avatar, useBestaetigen } from './Ui';
import { RoutenAnsicht } from './Route';
import { BuchenDialog } from './BuchenDialog';
import { IconHaken, IconUhr } from './Icons';

export function sitzPersonen(snap: Snapshot, f: Fahrt): Partial<Record<Sitz, SitzPerson | null>> {
  const plan = sitzbelegung(f, snap.buchungen.filter((b) => b.fahrt_id === f.id));
  const r: Partial<Record<Sitz, SitzPerson | null>> = {};
  for (const s of sitzeFuer(f.plaetze_gesamt)) {
    const b = plan[s];
    const p = b?.user_id ? snap.personen[b.user_id] : null;
    r[s] = b ? { id: b.id, name: p?.name ?? 'Gast', bild: p?.bild ?? null, beimAuto: !!b.bin_beim_auto_am, ich: b.user_id === snap.ich.id, kofferraum: !!b.kofferraum } : null;
  }
  return r;
}

/** Wer fährt? Der Fahrer der Fahrt – ohne Fahrer-ID der Admin. */
export function fahrerPerson(snap: Snapshot, f?: Pick<Fahrt, 'fahrer_id'>) {
  const id = f?.fahrer_id ?? snap.fahrerId;
  if (id === snap.ich.id || (!f?.fahrer_id && snap.ich.rolle === 'admin')) return { name: snap.ich.name ?? 'Ich', bild: snap.meinBild };
  const p = id ? snap.personen[id] : null;
  return p ? { name: p.name, bild: p.bild } : { name: 'Fahrer', bild: null };
}

export function FreiText({ f, snap }: { f: Fahrt; snap: Snapshot }) {
  const frei = freiePlaetze(f, snap.buchungen);
  const gesamt = f.plaetze_gesamt;
  return (
    <span className={`marke ${frei === 0 ? 'rot' : ''}`}>
      {frei === 0 ? 'voll' : `${frei} von ${gesamt} frei`}
      {f.bruder_faehrt_mit && <span style={{ fontWeight: 400 }}> · 1× {snap.einstellungen?.bruder_name ?? 'Bruder'}</span>}
    </span>
  );
}

/** Kleine Bilderreihe für offene Anfragen und Warteliste (nicht im Auto) */
export function Bilderreihe({ snap, f }: { snap: Snapshot; f: Fahrt }) {
  const offen = snap.buchungen.filter((b) => b.fahrt_id === f.id && b.status === 'ausstehend');
  const warte = snap.buchungen.filter((b) => b.fahrt_id === f.id && b.status === 'warteliste');
  if (!offen.length && !warte.length) return null;
  const reihe = (liste: Buchung[]) => (
    <div className="avatar-reihe">
      {liste.map((b) => {
        const p = b.user_id ? snap.personen[b.user_id] : null;
        return <Avatar key={b.id} name={b.user_id === snap.ich.id ? 'Du' : p?.name} bild={p?.bild} groesse={30} titel={b.user_id === snap.ich.id ? 'Du' : vorname(p?.name)} />;
      })}
    </div>
  );
  return (
    <div className="stapel" style={{ gap: 8 }}>
      {offen.length > 0 && (
        <div>
          <div className="klein leise">Angefragt</div>
          {reihe(offen)}
        </div>
      )}
      {warte.length > 0 && (
        <div>
          <div className="klein leise">Warteliste</div>
          {reihe(warte)}
        </div>
      )}
    </div>
  );
}

const STATUS_TEXT: Partial<Record<BuchungStatus, string>> = {
  ausstehend: 'Anfrage ausstehend',
  angenommen: 'Du fährst mit!',
  abgelehnt: 'Abgelehnt',
  zurueckgezogen: 'Zurückgezogen',
  kurzfristig_abgesagt: 'Kurzfristig abgesagt',
  gefahren: 'Mitgefahren',
  nicht_erschienen: 'Nicht erschienen',
};

export function MitfahrerFahrtKarte({ f, ersteKarte }: { f: Fahrt; ersteKarte: boolean }) {
  const { be, aktion, jetzt } = useApp();
  const snap = useSnap();
  const e = fahrtEinstellungen(snap, f)!;
  const [buchen, setBuchen] = useState<null | { warteliste: boolean; bearbeiten?: Buchung }>(null);
  const [routeOffen, setRouteOffen] = useState(ersteKarte);
  const { frage, element } = useBestaetigen();

  const eigene = snap.buchungen
    .filter((b) => b.fahrt_id === f.id && b.user_id === snap.ich.id)
    .sort((a, b) => b.erstellt_am.localeCompare(a.erstellt_am));
  const meine = eigene.find(istAktiv) ?? eigene[0] ?? null;
  const aktiv = meine && istAktiv(meine);
  const frei = freiePlaetze(f, snap.buchungen);
  const kannBuchen = buchbar(f, jetzt);
  const kannZurueck = zurueckziehbar(f, jetzt);
  const abgesagt = f.status === 'abgesagt';
  const darfNeu = !aktiv && (!meine || meine.status === 'zurueckgezogen' || meine.status === 'kurzfristig_abgesagt');

  const zurueckziehen = async () => {
    if (!meine) return;
    const min = Math.floor(minutenBis(abfahrt(f), new Date()));
    const kurz = min < e.kurzfristig_grenze_min && meine.status !== 'warteliste';
    const ok = await frage(
      'Mitfahrt zurückziehen?',
      <div className="stapel" style={{ gap: 8 }}>
        <p style={{ margin: 0 }}>
          {meine.status === 'angenommen' ? 'Dein Platz wird frei und der Nächste auf der Warteliste rückt nach.' : 'Deine Anfrage wird zurückgezogen.'}
        </p>
        {kurz && (
          <p className="rot fett" style={{ margin: 0 }}>
            Achtung: Es sind nur noch {min} Minuten bis zur Abfahrt. Das zählt als kurzfristige Absage und senkt deine Zuverlässigkeit.
          </p>
        )}
      </div>,
      'Zurückziehen',
    );
    if (ok) await aktion(() => be.zurueckziehen(meine.id), 'Tschüss, bis zum nächsten Mal!');
  };

  const statusMarke = () => {
    if (!meine) return null;
    if (meine.status === 'warteliste') return <span className="marke schwarz">Warteliste{meine.warteliste_position ? ` · Platz ${meine.warteliste_position}` : ''}</span>;
    const t = STATUS_TEXT[meine.status];
    return t ? <span className={`marke ${meine.status === 'angenommen' ? 'rot' : meine.status === 'ausstehend' ? 'schwarz' : 'grau'}`}>{t}</span> : null;
  };

  const minBis = minutenBis(abfahrt(f), jetzt);
  const bruder = f.bruder_faehrt_mit ? { name: e.bruder_name, bild: snap.bruderBild } : null;

  return (
    <article className="karte" style={abgesagt ? { opacity: 0.7 } : undefined}>
      <div className="karte-kopf">
        <div>
          <div className="karte-titel">{datumText(f.datum, undefined, true)}</div>
          <div className="reihe" style={{ gap: 6 }}>
            <IconUhr style={{ width: 18, height: 18 }} />
            <strong style={{ fontSize: '1.1rem', textDecoration: abgesagt ? 'line-through' : undefined }}>{hhmm(f.abfahrtszeit)}</strong>
            {minBis > 0 && minBis < 90 && !abgesagt && <span className="klein leise">in {Math.round(minBis)} Min</span>}
          </div>
        </div>
        <div className="stapel" style={{ gap: 6, alignItems: 'flex-end' }}>
          {abgesagt ? <span className="marke rot">Fällt aus</span> : <FreiText f={f} snap={snap} />}
          {statusMarke()}
        </div>
      </div>

      {abgesagt && <p className="rot klein">Diese Fahrt wurde abgesagt.{f.absage_grund ? ` ${f.absage_grund}` : ''}</p>}
      <p className="klein leise" style={{ marginTop: -4 }}>
        {snap.fahrer.some((x) => x.status === 'aktiv') && <>Fahrer: <strong>{fahrerName(snap, f)}</strong> · </>}
        {hatEigenenStart(f) ? (
          <>
            <span className="marke schwarz">Anderer Start</span> Treffpunkt: <strong>{e.treffpunkt}</strong>
          </>
        ) : (
          <>Treffpunkt: {e.treffpunkt}</>
        )}
        {autoNameZeigen(e, autoVon(e, f)) ? ` · Auto: ${autoVon(e, f).name}` : ''}
      </p>

      <div className="reihe" style={{ alignItems: 'flex-start', gap: 16 }}>
        <Sitzplan fahrer={fahrerPerson(snap, f)} bruder={bruder} sitze={sitzPersonen(snap, f)} plaetze={f.plaetze_gesamt} farbe={autoVon(e, f).farbe} breite={170} />
        <div className="stapel" style={{ flex: 1, minWidth: 140, gap: 12 }}>
          <Bilderreihe snap={snap} f={f} />
          {meine?.status === 'abgelehnt' && meine.begruendung && <p className="klein" style={{ margin: 0 }}>„{meine.begruendung}“</p>}
          {meine?.status === 'angenommen' && <p className="klein" style={{ margin: 0 }}>Einsteigen bitte! Ziel: {meine.zieladresse}</p>}
          {meine?.status === 'angenommen' && <FahrtFotos f={f} />}
          {aktiv && meine.status !== 'angenommen' && meine.rueckfrage && (
            <div className="kachel hinweis" style={{ padding: '8px 10px' }}>
              <div className="klein leise">Nachricht vom Fahrer</div>
              <div className="klein">„{meine.rueckfrage}“</div>
            </div>
          )}

          {!abgesagt && (
            <div className="stapel" style={{ gap: 8 }}>
              {darfNeu && kannBuchen && frei > 0 && (
                <button className="knopf rot" onClick={() => setBuchen({ warteliste: false })}>
                  Mitfahren
                </button>
              )}
              {darfNeu && kannBuchen && frei === 0 && (
                <button className="knopf" onClick={() => setBuchen({ warteliste: true })}>
                  Ab auf die Warteliste
                </button>
              )}
              {darfNeu && !kannBuchen && f.status === 'geplant' && minBis > -30 && <span className="klein leise">Buchungsschluss vorbei.</span>}

              {aktiv && meine.status !== 'angenommen' && kannBuchen && (
                <button className={`knopf ${meine.rueckfrage ? 'rot' : 'leer klein'}`} onClick={() => setBuchen({ warteliste: meine.status === 'warteliste', bearbeiten: meine })}>
                  Anfrage ändern
                </button>
              )}
              {aktiv && meine.status === 'angenommen' && binBeimAutoMoeglich(f, jetzt) && (
                <button
                  className={`knopf ${meine.bin_beim_auto_am ? 'schwarz' : ''}`}
                  onClick={() => aktion(() => be.binBeimAuto(meine.id, !meine.bin_beim_auto_am), meine.bin_beim_auto_am ? undefined : 'Super, der Fahrer sieht dich!')}
                >
                  <IconHaken /> {meine.bin_beim_auto_am ? 'Bin beim Auto ✓' : 'Bin beim Auto'}
                </button>
              )}
              {aktiv &&
                (kannZurueck ? (
                  <button className="knopf leer klein" onClick={zurueckziehen}>
                    Mitfahrt zurückziehen
                  </button>
                ) : (
                  <div>
                    <button className="knopf leer klein" disabled>
                      Mitfahrt zurückziehen
                    </button>
                    <div className="klein leise">Zu spät zum Zurückziehen – bitte direkt beim Fahrer melden.</div>
                  </div>
                ))}
            </div>
          )}
        </div>
      </div>

      {!abgesagt && (
        <>
          <hr className="trenner" />
          {routeOffen ? (
            <RoutenAnsicht f={f} />
          ) : (
            <button className="knopf leer klein" onClick={() => setRouteOffen(true)}>
              Aktuelle Route anzeigen
            </button>
          )}
        </>
      )}

      {buchen && <BuchenDialog f={f} warteliste={buchen.warteliste} bearbeiten={buchen.bearbeiten} schliessen={() => setBuchen(null)} />}
      {element}
    </article>
  );
}

