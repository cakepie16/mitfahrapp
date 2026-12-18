'use client';

import { useState } from 'react';
import type { Buchung, Fahrt, Ort } from '@/lib/types';
import {
  abfahrt,
  addMin,
  datumText,
  euro,
  extrakosten,
  freiePlaetze,
  hhmm,
  istAktiv,
  km,
  kostenParameter,
  minZuZeit,
  ranglistenPunkte,
  zeitZuMin,
  zuverlaessigkeit,
} from '@/lib/logic';
import { ablehnungZuruecknehmen, anfrageEntscheiden, abschlussSetzen, rueckfrageSenden, bruderSetzen, belegtePlaetze, fahrtAutoSetzen, bruderSoll, fahrtAbsagen, fahrtBestaetigen, fahrtStartSetzen, fahrtVerschieben, fahrtVerwerfen, sitzTauschen } from '@/lib/admin';
import { useApp, useSnap } from './AppContext';
import { Sitzplan } from './Sitzplan';
import { FahrtFotos } from './FahrtFotos';
import { autoListe, autoVon } from '@/lib/auto';
import { einstellungenFuer, fahrerName, fahrtEinstellungen, hatEigenenStart, istAdminFahrt } from '@/lib/fahrer';
import { AdressSuche } from './Formular';
import { Bilderreihe, FreiText, fahrerPerson, sitzPersonen } from './FahrtKarte';
import { RoutenAnsicht, useRoutenPlan } from './Route';
import { Avatar, Dialog, Sterne } from './Ui';
import { IconHaken, IconKreuz, IconUhr } from './Icons';

export function usePersonInfo() {
  const snap = useSnap();
  const e = snap.einstellungen!;
  const datum = (id: string) => snap.fahrten.find((f) => f.id === id)?.datum;
  return (userId: string | null) => {
    // Fahrer (nicht Admin) sehen nicht alle Buchungen – ihre Kennzahlen kommen vom Server
    const k = !snap.admin && userId ? snap.mitfahrerKennzahlen[userId] : undefined;
    if (!snap.admin) {
      return { person: userId ? snap.personen[userId] : null, sterne: null, zuv: k?.zuverlaessigkeit ?? 100, punkte: k?.punkte ?? 0, bisher: k?.gefahren ?? 0 };
    }
    const eigene = snap.buchungen.filter((b) => b.user_id === userId);
    const zuv = zuverlaessigkeit(eigene, datum, new Date());
    const sterne = userId ? snap.admin?.bewertungen[userId]?.sterne ?? null : null;
    return {
      person: userId ? snap.personen[userId] : null,
      sterne,
      zuv,
      punkte: ranglistenPunkte(zuv, sterne, e),
      bisher: eigene.filter((b) => b.status === 'gefahren').length,
    };
  };
}

function AnfrageZeile({ b, f, voll }: { b: Buchung; f: Fahrt; voll: boolean }) {
  const { be, aktion } = useApp();
  const snap = useSnap();
  const info = usePersonInfo()(b.user_id);
  const [begruendung, setBegruendung] = useState('');
  const [mitText, setMitText] = useState(false);
  const [frageOffen, setFrageOffen] = useState(false);
  const [frage, setFrage] = useState('');
  const geaendert = !!b.geaendert_am && (!b.rueckfrage_am || b.geaendert_am > b.rueckfrage_am);
  const preis = kostenParameter(f, fahrtEinstellungen(snap, f)!);
  // Anteil am Umweg, wenn diese Anfrage zu den bereits Angenommenen dazukommt:
  // Wer zum selben Ziel will, teilt sich den Umweg (und damit die Kosten).
  const { plan } = useRoutenPlan(f, b.ziel_lat != null && b.ziel_lng != null ? { id: b.id, pos: { lat: b.ziel_lat, lng: b.ziel_lng } } : null);
  const halt = plan?.halte.find((h) => h.id === b.id);
  const alleinKm = b.umweg_km ?? 0;
  const anteilKm = halt ? halt.anteilKm : alleinKm;
  const anteilMin = halt ? halt.anteilMin : b.umweg_min ?? 0;
  const geteilt = !!halt && alleinKm - anteilKm > 0.05;
  const kosten = extrakosten(anteilKm, preis);
  const warte = b.status === 'warteliste';
  return (
    <div className="kachel stapel" style={{ gap: 8 }}>
      <div className="reihe" style={{ alignItems: 'flex-start' }}>
        <Avatar name={info.person?.name} bild={info.person?.bild} groesse={44} />
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="reihe-zwischen" style={{ gap: 6 }}>
            <strong>
              {warte && b.warteliste_position ? `${b.warteliste_position}. ` : ''}
              {info.person?.name ?? 'Gelöschtes Konto'}
              {geaendert && <span className="marke schwarz" style={{ marginLeft: 6 }}>geändert</span>}
            </strong>
            <Sterne wert={info.sterne} groesse={15} />
          </div>
          <div className="klein leise">
            {info.zuv} % zuverlässig · {info.punkte} Punkte · {info.bisher}× mitgefahren
          </div>
          <div className="klein" style={{ marginTop: 4 }}>
            Ziel: <strong>{b.zieladresse}</strong>
          </div>
          <div className="klein">
            Umweg: <strong>{anteilKm === 0 ? 'keiner' : `+${km(anteilKm)}, +${Math.round(anteilMin)} Min`}</strong> · Extrakosten ca. {euro(kosten)}
          </div>
          {geteilt && (
            <div className="klein leise">
              Allein wären es +{km(alleinKm)} ({euro(extrakosten(alleinKm, preis))}) – der Umweg wird mit den anderen geteilt.
            </div>
          )}
          {b.nachricht && <div className="klein" style={{ marginTop: 4 }}>„{b.nachricht}“</div>}
          {b.rueckfrage && (
            <div className="klein leise" style={{ marginTop: 4 }}>
              Deine Nachricht: „{b.rueckfrage}“ · wartet auf Änderung
            </div>
          )}
        </div>
      </div>
      {frageOffen && (
        <div className="stapel" style={{ gap: 6 }}>
          <textarea
            value={frage}
            onChange={(e) => setFrage(e.target.value)}
            maxLength={300}
            autoFocus
            placeholder="z. B. Geht auch der Bahnhof statt deiner Heimadresse?"
            aria-label="Nachricht an den Mitfahrer"
          />
          <div className="reihe" style={{ justifyContent: 'flex-end', gap: 6 }}>
            <button className="knopf leer klein" onClick={() => setFrageOffen(false)}>
              Abbrechen
            </button>
            <button
              className="knopf schwarz klein"
              disabled={!frage.trim()}
              onClick={() =>
                aktion(() => rueckfrageSenden(be, snap, b, frage), 'Nachricht gesendet').then((ok) => {
                  if (!ok) return;
                  setFrage('');
                  setFrageOffen(false);
                })
              }
            >
              Senden
            </button>
          </div>
        </div>
      )}
      {mitText && <input type="text" placeholder="Kurze Begründung (freiwillig)" value={begruendung} onChange={(e) => setBegruendung(e.target.value)} maxLength={120} />}
      <div className="reihe" style={{ justifyContent: 'flex-end', gap: 6, flexWrap: 'wrap' }}>
        {!frageOffen && (
          <button className="knopf leer klein" onClick={() => setFrageOffen(true)}>
            Nachricht
          </button>
        )}
        {!mitText && (
          <button className="knopf leer klein" onClick={() => setMitText(true)}>
            + Begründung
          </button>
        )}
        <button className="knopf klein" onClick={() => aktion(() => anfrageEntscheiden(be, snap, b, false, begruendung), 'Abgelehnt')}>
          <IconKreuz /> Ablehnen
        </button>
        <button className="knopf rot klein" disabled={voll} title={voll ? 'Keine Plätze mehr frei' : undefined} onClick={() => aktion(() => anfrageEntscheiden(be, snap, b, true, begruendung), 'Einsteigen bitte!')}>
          <IconHaken /> Annehmen
        </button>
      </div>
    </div>
  );
}

function AbgelehntZeile({ b }: { b: Buchung }) {
  const { be, aktion } = useApp();
  const snap = useSnap();
  const info = usePersonInfo()(b.user_id);
  return (
    <div className="kachel reihe" style={{ gap: 10 }}>
      <Avatar name={info.person?.name} bild={info.person?.bild} groesse={36} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <strong>{info.person?.name ?? 'Gelöschtes Konto'}</strong>
        <div className="klein leise">
          Ziel: {b.zieladresse}
          {b.begruendung ? ` · „${b.begruendung}“` : ''}
        </div>
      </div>
      <button className="knopf leer klein" onClick={() => aktion(() => ablehnungZuruecknehmen(be, snap, b), 'Anfrage ist wieder offen')}>
        Ablehnung zurücknehmen
      </button>
    </div>
  );
}

function SpaeterDialog({ f, schliessen }: { f: Fahrt; schliessen: () => void }) {
  const { be, aktion } = useApp();
  const snap = useSnap();
  const [frei, setFrei] = useState(hhmm(f.abfahrtszeit));
  const los = (zeit: string) => aktion(() => fahrtVerschieben(be, snap, f, zeit), `Neue Abfahrt ${zeit} – alle wissen Bescheid`).then(schliessen);
  return (
    <Dialog offen titel="Später losfahren" schliessen={schliessen}>
      <div className="stapel">
        <p className="leise" style={{ margin: 0 }}>Alle Mitfahrer und die Warteliste werden sofort benachrichtigt. Route, Ankunftszeiten und Fristen passen sich an.</p>
        <div className="reihe">
          {[5, 10, 15].map((m) => (
            <button key={m} className="knopf" onClick={() => los(minZuZeit(zeitZuMin(f.abfahrtszeit) + m))}>
              +{m} Min
            </button>
          ))}
        </div>
        <div className="reihe">
          <input type="time" value={frei} onChange={(e) => setFrei(e.target.value)} style={{ width: 'auto' }} aria-label="Neue Abfahrtszeit" />
          <button className="knopf schwarz" disabled={!frei || frei === hhmm(f.abfahrtszeit)} onClick={() => los(frei)}>
            Übernehmen
          </button>
        </div>
      </div>
    </Dialog>
  );
}

function StartDialog({ f, schliessen }: { f: Fahrt; schliessen: () => void }) {
  const { be, aktion } = useApp();
  const snap = useSnap();
  const eigen = hatEigenenStart(f);
  const [ort, setOrt] = useState<Ort | null>(eigen ? { label: f.start_adresse || 'Anderer Start', lat: f.start_lat!, lng: f.start_lng! } : null);
  const basis = einstellungenFuer(snap, f.fahrer_id);
  const schule = basis?.schul_lat != null && basis.schul_lng != null ? { lat: basis.schul_lat, lng: basis.schul_lng } : null;
  const setzen = (o: Ort | null) =>
    aktion(() => fahrtStartSetzen(be, snap, f, o), o ? 'Neuer Start – alle wissen Bescheid' : 'Wieder ab der Schule – alle wissen Bescheid').then(schliessen);
  const gleich = eigen && ort?.lat === f.start_lat && ort?.lng === f.start_lng;
  return (
    <Dialog offen titel="Woanders losfahren" schliessen={schliessen}>
      <div className="stapel">
        <p className="leise" style={{ margin: 0 }}>
          Von wo fährst du bei dieser Fahrt los? Alle Mitfahrer und die Warteliste werden sofort benachrichtigt. Route, Umwege und Kosten passen sich an.
        </p>
        <AdressSuche wert={ort} aendern={setOrt} nahe={schule} platzhalter="z. B. Sporthalle, Bahnhof …" autoFocus />
        <div className="reihe">
          <button className="knopf schwarz" disabled={!ort || gleich} onClick={() => ort && setzen(ort)}>
            Übernehmen
          </button>
          {eigen && (
            <button className="knopf leer" onClick={() => setzen(null)}>
              Doch an der Schule
            </button>
          )}
        </div>
      </div>
    </Dialog>
  );
}

function AbsagenDialog({ f, schliessen }: { f: Fahrt; schliessen: () => void }) {
  const { be, aktion } = useApp();
  const snap = useSnap();
  const [grund, setGrund] = useState('');
  return (
    <Dialog offen titel="Fahrt absagen?" schliessen={schliessen}>
      <div className="stapel">
        <p style={{ margin: 0 }}>Alle angenommenen Mitfahrer, offenen Anfragen und die Warteliste werden benachrichtigt.</p>
        <input type="text" placeholder="Grund (freiwillig), z. B. Auto in der Werkstatt" value={grund} onChange={(e) => setGrund(e.target.value)} maxLength={120} />
        <button className="knopf rot" onClick={() => aktion(() => fahrtAbsagen(be, snap, f, grund), 'Fahrt abgesagt').then(schliessen)}>
          Fahrt absagen
        </button>
      </div>
    </Dialog>
  );
}

/** Bruder kommt dazu, aber die Fahrt ist voll: Wen trage ich aus? */
export function BruderKonfliktDialog({ f, schliessen, manuell = true }: { f: Fahrt; schliessen: () => void; manuell?: boolean }) {
  const { be, aktion } = useApp();
  const snap = useSnap();
  const angenommen = snap.buchungen.filter((b) => b.fahrt_id === f.id && b.status === 'angenommen');
  const info = usePersonInfo();
  return (
    <Dialog offen titel={`${snap.einstellungen!.bruder_name} fährt mit – aber es ist voll`} schliessen={schliessen}>
      <div className="stapel">
        <p style={{ margin: 0 }}>Wen trägst du aus? Die Person wird benachrichtigt.</p>
        {angenommen.map((b) => {
          const i = info(b.user_id);
          return (
            <button key={b.id} className="knopf breit" style={{ justifyContent: 'flex-start' }} onClick={() => aktion(() => bruderSetzen(be, snap, f, true, manuell, b.id), 'Erledigt').then(schliessen)}>
              <Avatar name={i.person?.name} bild={i.person?.bild} groesse={30} />
              {i.person?.name} <span className="leise klein">· {i.punkte} Punkte</span>
            </button>
          );
        })}
        <button className="knopf leer" onClick={schliessen}>
          Doch nicht
        </button>
      </div>
    </Dialog>
  );
}

export function AdminFahrtKarte({ f, offen = true }: { f: Fahrt; offen?: boolean }) {
  const { be, aktion, jetzt } = useApp();
  const snap = useSnap();
  const e = fahrtEinstellungen(snap, f)!;
  const adminFahrt = istAdminFahrt(f);
  const [dialog, setDialog] = useState<null | 'spaeter' | 'start' | 'absagen' | 'bruder'>(null);
  const [aufgeklappt, setAufgeklappt] = useState(offen);
  const vonFahrt = snap.buchungen.filter((b) => b.fahrt_id === f.id);
  const frei = freiePlaetze(f, vonFahrt);
  const anfragen = vonFahrt.filter((b) => b.status === 'ausstehend').sort((a, b) => a.erstellt_am.localeCompare(b.erstellt_am));
  const warteliste = vonFahrt.filter((b) => b.status === 'warteliste').sort((a, b) => (a.warteliste_position ?? 99) - (b.warteliste_position ?? 99));
  const vorbei = addMin(abfahrt(f), 30) < jetzt;
  // Abgelehnte, die noch keine neue Anfrage für diese Fahrt haben (jeweils die letzte Ablehnung)
  const abgelehnt = vonFahrt
    .filter((b) => b.status === 'abgelehnt' && !vonFahrt.some((x) => x.user_id === b.user_id && istAktiv(x)))
    .sort((a, b) => (b.entschieden_am ?? '').localeCompare(a.entschieden_am ?? ''))
    .filter((b, i, alle) => alle.findIndex((x) => x.user_id === b.user_id) === i);
  const bruder = f.bruder_faehrt_mit ? { name: e.bruder_name, bild: snap.bruderBild } : null;
  const autos = autoListe(e);
  const auto = autoVon(e, f);
  const bewertungen = snap.fahrtBewertungen.filter((b) => b.fahrt_id === f.id);
  const schnitt = bewertungen.length ? bewertungen.reduce((x, b) => x + b.sterne, 0) / bewertungen.length : null;
  const autoBruder = adminFahrt && snap.admin ? bruderSoll(snap, f) : false;

  const bruderUmschalten = async (wert: 'mit' | 'ohne' | 'auto') => {
    const mit = wert === 'auto' ? autoBruder : wert === 'mit';
    if (mit && !f.bruder_faehrt_mit && frei === 0) return setDialog('bruder');
    await aktion(() => bruderSetzen(be, snap, f, mit, wert !== 'auto'));
  };

  return (
    <article className="karte" style={f.status === 'abgesagt' ? { opacity: 0.7 } : undefined}>
      <div className="karte-kopf">
        <div>
          <div className="karte-titel">{datumText(f.datum, undefined, true)}</div>
          <div className="reihe" style={{ gap: 6 }}>
            <IconUhr style={{ width: 18, height: 18 }} />
            <strong style={{ fontSize: '1.1rem' }}>{hhmm(f.abfahrtszeit)}</strong>
            {f.quelle === 'manuell' && adminFahrt && <span className="marke grau">von Hand</span>}
            {!adminFahrt && snap.ich.rolle === 'admin' && <span className="marke schwarz">Fahrer: {fahrerName(snap, f)}</span>}
            {autos.length > 1 && <span className="marke grau">{auto.name}</span>}
          </div>
          {hatEigenenStart(f) && <div className="klein">Start: <strong>{f.start_adresse || 'anderer Ort'}</strong></div>}
        </div>
        <div className="stapel" style={{ gap: 6, alignItems: 'flex-end' }}>
          {f.status === 'vorgeschlagen' && <span className="marke grau">Vorschlag</span>}
          {f.status === 'abgesagt' && <span className="marke rot">abgesagt</span>}
          {f.status === 'abgeschlossen' && <span className="marke grau">gefahren</span>}
          {schnitt != null && (
            <span
              className="marke schwarz"
              title={bewertungen.map((b) => `${snap.personen[b.user_id]?.name ?? '?'}: ${b.sterne} Sterne`).join('\n')}
            >
              ★ {schnitt.toLocaleString('de-AT', { maximumFractionDigits: 1 })} · {bewertungen.length} Bewertung{bewertungen.length > 1 ? 'en' : ''}
            </span>
          )}
          {(f.status === 'geplant' || f.status === 'vorgeschlagen') && <FreiText f={f} snap={snap} />}
          {anfragen.length > 0 && <span className="marke schwarz">{anfragen.length} neue Anfrage{anfragen.length > 1 ? 'n' : ''}</span>}
        </div>
      </div>

      {f.status === 'vorgeschlagen' && (
        <div className="reihe" style={{ marginBottom: 10 }}>
          <span className="klein leise" style={{ flex: 1 }}>Aus deinem Stundenplan (Unterrichtsende {f.unterrichtsende_vorschlag}). Erst bestätigte Fahrten sind buchbar.</span>
          <button className="knopf klein" onClick={() => aktion(() => fahrtVerwerfen(be, f), 'Verworfen')}>
            Verwerfen
          </button>
          <button className="knopf rot klein" onClick={() => aktion(() => fahrtBestaetigen(be, snap, f), 'Bestätigt – jetzt buchbar')}>
            Bestätigen
          </button>
        </div>
      )}

      {!aufgeklappt ? (
        <button className="knopf leer klein" onClick={() => setAufgeklappt(true)}>
          Details anzeigen
        </button>
      ) : (
        <div className="stapel">
          <div className="reihe" style={{ alignItems: 'flex-start', gap: 16 }}>
            <Sitzplan
              fahrer={fahrerPerson(snap, f)}
              bruder={bruder}
              sitze={sitzPersonen(snap, f)}
              plaetze={f.plaetze_gesamt}
              farbe={auto.farbe}
              breite={180}
              tauschen={f.status === 'geplant' || f.status === 'vorgeschlagen' ? (id, ziel) => aktion(() => sitzTauschen(be, f, snap.buchungen, id, ziel)) : undefined}
              kofferraum={
                f.status === 'geplant' || f.status === 'vorgeschlagen'
                  ? (id, rein) => aktion(() => be.aendern('buchung', { id }, { kofferraum: rein }), rein ? 'Ab in den Kofferraum! 😄' : 'Wieder auf dem Sitz')
                  : undefined
              }
            />
            <div className="stapel" style={{ flex: 1, minWidth: 160, gap: 10 }}>
              <Bilderreihe snap={snap} f={f} />
              <FahrtFotos f={f} />
              {(f.status === 'geplant' || f.status === 'vorgeschlagen') && !vorbei && (
                <>
                  {autos.length > 1 && (
                    <label className="feld klein">
                      Auto
                      <select
                        value={auto.id}
                        onChange={(x) => {
                          const neu = autos.find((a) => a.id === x.target.value);
                          if (neu) aktion(() => fahrtAutoSetzen(be, snap, f, neu), `Fährt mit ${neu.name}`);
                        }}
                      >
                        {autos.map((a) => (
                          <option key={a.id} value={a.id} disabled={belegtePlaetze(snap, f) > a.plaetze}>
                            {a.name} ({a.plaetze + 1} Sitze){belegtePlaetze(snap, f) > a.plaetze ? ' – zu klein' : ''}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {adminFahrt && snap.admin && (
                    <label className="feld klein">
                      {e.bruder_name}
                      <select
                        value={f.bruder_manuell_gesetzt ? (f.bruder_faehrt_mit ? 'mit' : 'ohne') : 'auto'}
                        onChange={(x) => bruderUmschalten(x.target.value as 'mit' | 'ohne' | 'auto')}
                      >
                        <option value="auto">automatisch ({autoBruder ? 'fährt mit' : 'fährt nicht mit'})</option>
                        <option value="mit">fährt mit</option>
                        <option value="ohne">fährt nicht mit</option>
                      </select>
                    </label>
                  )}
                  {f.status === 'geplant' && (
                    <div className="reihe" style={{ gap: 6 }}>
                      <button className="knopf klein" onClick={() => setDialog('spaeter')}>
                        Später losfahren
                      </button>
                      <button className="knopf klein" onClick={() => setDialog('start')}>
                        Woanders losfahren
                      </button>
                      <button className="knopf leer klein" onClick={() => setDialog('absagen')}>
                        Absagen
                      </button>
                    </div>
                  )}
                  <span className="klein leise">Tipp: Personen im Auto auf einen anderen Sitz ziehen (oder antippen und Zielsitz tippen).</span>
                </>
              )}
            </div>
          </div>

          {anfragen.length > 0 && (
            <div className="stapel" style={{ gap: 8 }}>
              <h3 style={{ margin: 0 }}>Anfragen</h3>
              {frei === 0 && <p className="klein rot" style={{ margin: 0 }}>Keine Plätze mehr frei – Annehmen ist gesperrt.</p>}
              {anfragen.map((b) => (
                <AnfrageZeile key={b.id} b={b} f={f} voll={frei === 0} />
              ))}
            </div>
          )}
          {warteliste.length > 0 && (
            <div className="stapel" style={{ gap: 8 }}>
              <h3 style={{ margin: 0 }}>Warteliste</h3>
              <p className="klein leise" style={{ margin: 0 }}>Sortiert nach Ranglisten-Punkten. Wird ein Platz frei, rückt der Erste automatisch als Anfrage nach.</p>
              {warteliste.map((b) => (
                <AnfrageZeile key={b.id} b={b} f={f} voll />
              ))}
            </div>
          )}

          {abgelehnt.length > 0 && f.status === 'geplant' && !vorbei && (
            <div className="stapel" style={{ gap: 8 }}>
              <h3 style={{ margin: 0 }}>Abgelehnt</h3>
              {abgelehnt.map((b) => (
                <AbgelehntZeile key={b.id} b={b} />
              ))}
            </div>
          )}

          {f.status === 'abgeschlossen' || vorbei ? <Anwesenheit f={f} /> : null}

          {f.status !== 'abgesagt' && <RoutenAnsicht f={f} />}
        </div>
      )}

      {dialog === 'spaeter' && <SpaeterDialog f={f} schliessen={() => setDialog(null)} />}
      {dialog === 'start' && <StartDialog f={f} schliessen={() => setDialog(null)} />}
      {dialog === 'absagen' && <AbsagenDialog f={f} schliessen={() => setDialog(null)} />}
      {dialog === 'bruder' && <BruderKonfliktDialog f={f} schliessen={() => setDialog(null)} />}
    </article>
  );
}

/** Nach der Fahrt: „gefahren“ (Standard) oder „nicht erschienen“ */
export function Anwesenheit({ f }: { f: Fahrt }) {
  const { be, aktion } = useApp();
  const snap = useSnap();
  const liste = snap.buchungen.filter((b) => b.fahrt_id === f.id && ['angenommen', 'gefahren', 'nicht_erschienen'].includes(b.status));
  if (!liste.length) return null;
  return (
    <div className="stapel" style={{ gap: 6 }}>
      <h3 style={{ margin: 0 }}>Wer war dabei?</h3>
      {liste.map((b) => {
        const p = b.user_id ? snap.personen[b.user_id] : null;
        return (
          <div key={b.id} className="reihe-zwischen">
            <span className="reihe" style={{ gap: 8 }}>
              <Avatar name={p?.name} bild={p?.bild} groesse={28} /> {p?.name ?? 'Gelöschtes Konto'}
            </span>
            <span className="reihe" style={{ gap: 4 }}>
              <button className={`knopf klein ${b.status !== 'nicht_erschienen' ? 'schwarz' : ''}`} onClick={() => aktion(() => abschlussSetzen(be, b, 'gefahren'))} aria-pressed={b.status !== 'nicht_erschienen'}>
                gefahren
              </button>
              <button className={`knopf klein ${b.status === 'nicht_erschienen' ? 'rot' : ''}`} onClick={() => aktion(() => abschlussSetzen(be, b, 'nicht_erschienen'))} aria-pressed={b.status === 'nicht_erschienen'}>
                nicht erschienen
              </button>
            </span>
          </div>
        );
      })}
      <p className="klein leise" style={{ margin: 0 }}>Wer angenommen war, zählt automatisch als „gefahren“.</p>
    </div>
  );
}
