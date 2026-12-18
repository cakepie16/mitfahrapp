'use client';

// „Aktuelle Route“: Karte + Gesamtumweg + Reihenfolge der Halte mit Ankunftszeit
import { useEffect, useState } from 'react';
import type { Buchung, Fahrt, LatLng, Snapshot } from '@/lib/types';
import { abfahrt, addMin, belegtSitz, km, pad, vorname } from '@/lib/logic';
import { planeRoute, type RoutenPlan } from '@/lib/route';
import { startZiel } from '@/lib/admin';
import { fahrtEinstellungen, hatEigenenStart } from '@/lib/fahrer';
import { useApp } from './AppContext';
import { RoutenKarte, type KartenHalt } from './RoutenKarte';
import { Avatar } from './Ui';

export function uhrzeit(d: Date) {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function haltePerson(snap: Snapshot, b: Buchung) {
  const p = b.user_id ? snap.personen[b.user_id] : null;
  return { name: b.user_id === snap.ich.id ? 'Du' : vorname(p?.name ?? 'Gast'), bild: p?.bild ?? null };
}

/** Plant die Route einer Fahrt (optional mit einem zusätzlichen Vorschau-Ziel). */
export function useRoutenPlan(f: Fahrt, vorschau?: { id: string; pos: LatLng } | null) {
  const { be, snap } = useApp();
  const [plan, setPlan] = useState<RoutenPlan | null>(null);
  const sz = startZiel(fahrtEinstellungen(snap!, f));
  const halte = snap!.buchungen
    .filter((b) => b.fahrt_id === f.id && belegtSitz(b) && b.ziel_lat != null && b.ziel_lng != null)
    .map((b) => ({ id: b.id, pos: { lat: b.ziel_lat!, lng: b.ziel_lng! } }));
  if (vorschau) halte.push(vorschau);
  const key = JSON.stringify([sz, halte]);
  useEffect(() => {
    if (!sz) return;
    let ab = false;
    planeRoute(be.routing, sz.weg, halte).then((p) => !ab && setPlan(p), () => !ab && setPlan(null));
    return () => {
      ab = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, be]);
  return { plan, sz };
}

export function RoutenAnsicht({ f, vorschau, vorschauName }: { f: Fahrt; vorschau?: { id: string; pos: LatLng } | null; vorschauName?: string }) {
  const { be, snap } = useApp();
  const { plan, sz } = useRoutenPlan(f, vorschau);
  if (!sz) return <p className="klein leise">Die Route erscheint, sobald der Fahrer Schul- und Heimadresse eingetragen hat.</p>;
  const start = abfahrt(f);
  const startName = hatEigenenStart(f) ? (f.start_adresse || 'Anderer Start').split(',')[0] : undefined;
  const halte: (KartenHalt & { ankunft?: Date })[] = (plan?.halte ?? []).map((h) => {
    if (h.id === vorschau?.id) return { id: h.id, pos: h.pos, name: vorschauName ?? 'Du', bild: snap!.meinBild, vorschau: true, ankunft: addMin(start, h.ankunftMin) };
    const b = snap!.buchungen.find((x) => x.id === h.id)!;
    return { id: h.id, pos: h.pos, ...haltePerson(snap!, b), ankunft: addMin(start, h.ankunftMin) };
  });
  return (
    <div className="stapel" style={{ gap: 8 }}>
      <RoutenKarte routing={be.routing} weg={sz.weg} reihenfolge={plan?.weg ?? null} halte={halte} startName={startName} />
      {plan && (
        <div className="klein">
          <div className="reihe" style={{ gap: 14 }}>
            <span>
              <strong>Umweg gesamt:</strong> {plan.umwegKm === 0 ? 'keiner' : `+${km(plan.umwegKm)}, +${Math.round(plan.umwegMin)} Min`}
            </span>
            <span className="leise">
              Strecke {km(plan.gesamt.km)} · {Math.round(plan.gesamt.min)} Min
            </span>
          </div>
          <ol style={{ margin: '6px 0 0', paddingLeft: 0, listStyle: 'none', display: 'flex', flexDirection: 'column', gap: 4 }}>
            <li className="reihe" style={{ gap: 8 }}>
              <span className="leise" style={{ width: 42 }}>{uhrzeit(start)}</span> Abfahrt {startName ?? 'Schule'}
            </li>
            {halte.map((h) => (
              <li key={h.id} className="reihe" style={{ gap: 8 }}>
                <span className="leise" style={{ width: 42 }}>~{uhrzeit(h.ankunft!)}</span>
                <Avatar name={h.name} bild={h.bild} groesse={22} />
                {h.name}
                {h.vorschau && <span className="marke grau">Vorschau</span>}
              </li>
            ))}
            <li className="reihe" style={{ gap: 8 }}>
              <span className="leise" style={{ width: 42 }}>~{uhrzeit(addMin(start, plan.gesamt.min))}</span> Zuhause (Fahrer)
            </li>
          </ol>
        </div>
      )}
    </div>
  );
}
