// Tests der Fachregeln: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bruderImFenster, dosen, extrakosten, freiePlaetze, naechsterSitz, ranglistenPunkte, sitzbelegung, stornoErgebnis, zuverlaessigkeit } from '../src/lib/logic.ts';

const gew = { gewicht_zuverlaessigkeit: 70, gewicht_bewertung: 30 };

test('Ranglisten-Punkte wie im Beispiel der Spezifikation', () => {
  assert.equal(ranglistenPunkte(90, 5, gew), 93);
  assert.equal(ranglistenPunkte(100, 1, gew), 76);
  assert.equal(ranglistenPunkte(100, null, gew), 88); // unbewertet = 3 Sterne
});

test('Extrakosten: 5 km × 8 l/100 km × 1,90 €/l = 0,76 €', () => {
  assert.equal(extrakosten(5, { verbrauch: 8, spritpreis: 1.9, verschleiss: 0 }), 0.76);
  assert.equal(extrakosten(5, { verbrauch: 8, spritpreis: 1.9, verschleiss: 0.05 }), 1.01);
});

test('Dosen: 4,50 € = 6 Clever = 2,5 Red Bull', () => {
  assert.equal(dosen(4.5, 0.49, 0.25), 6);
  assert.equal(dosen(4.5, 1.59, 0.25), 2.5);
});

test('Freie Plätze = 4 − Bruder − angenommene', () => {
  const b = [{ fahrt_id: 'f', status: 'angenommen' as const }, { fahrt_id: 'f', status: 'ausstehend' as const }];
  assert.equal(freiePlaetze({ id: 'f', plaetze_gesamt: 4, bruder_faehrt_mit: false }, b), 3);
  assert.equal(freiePlaetze({ id: 'f', plaetze_gesamt: 4, bruder_faehrt_mit: true }, b), 2);
});

test('Sitzplan: zuerst Beifahrer, mit Bruder nur Rücksitze; Beifahrer rückt nach hinten', () => {
  const a = { id: 'a', status: 'angenommen' as const, sitzplatz: null, erstellt_am: '1', entschieden_am: '1' };
  assert.equal(naechsterSitz({ bruder_faehrt_mit: false }, []), 'beifahrer');
  assert.equal(naechsterSitz({ bruder_faehrt_mit: true }, []), 'hinten_rechts');
  const plan = sitzbelegung({ bruder_faehrt_mit: true }, [{ ...a, sitzplatz: 'beifahrer' as const }]);
  assert.equal(plan.beifahrer, null);
  assert.equal(plan.hinten_rechts?.id, 'a');
});

test('Zuverlässigkeit über 3 Monate, neue Mitfahrer 100 %', () => {
  const jetzt = new Date('2026-12-11T12:00:00');
  const d = () => '2026-11-20';
  assert.equal(zuverlaessigkeit([], d, jetzt), 100);
  const b = (status: string) => ({ status: status as 'gefahren', fahrt_id: 'x' });
  assert.equal(zuverlaessigkeit([b('gefahren'), b('gefahren'), b('gefahren'), b('nicht_erschienen'), b('zurueckgezogen')], d, jetzt), 75);
  assert.equal(zuverlaessigkeit([b('kurzfristig_abgesagt')], () => '2026-08-01', jetzt), 100); // zu alt
});

test('Zurückziehen: unter 30 Min. kurzfristig, Warteliste nie', () => {
  const f = { datum: '2026-12-11', abfahrtszeit: '13:00' };
  const e = { kurzfristig_grenze_min: 30 };
  assert.equal(stornoErgebnis({ status: 'angenommen' }, f, e, new Date('2026-12-11T12:45:00')).status, 'kurzfristig_abgesagt');
  assert.equal(stornoErgebnis({ status: 'angenommen' }, f, e, new Date('2026-12-11T12:00:00')).status, 'zurueckgezogen');
  assert.equal(stornoErgebnis({ status: 'warteliste' }, f, e, new Date('2026-12-11T12:50:00')).status, 'zurueckgezogen');
});

test('Bruder-Regel ±15 Minuten', () => {
  assert.equal(bruderImFenster('13:08', '13:05', 15), true);
  assert.equal(bruderImFenster('13:08', '13:25', 15), false);
  assert.equal(bruderImFenster('13:08', null, 15), false);
});
