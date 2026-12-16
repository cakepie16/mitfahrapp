// Tests der Sitzvergabe für verschiedene Autogrößen: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { naechsterSitz, sitzbelegung, sitzeFuer } from '../src/lib/logic.ts';

const buchung = (id: string, sitzplatz: string | null = null, min = 0) => ({
  id,
  status: 'angenommen' as const,
  sitzplatz: sitzplatz as never,
  erstellt_am: new Date(Date.UTC(2026, 0, 1, 12, min)).toISOString(),
});

test('5-Sitzer hat 4 Plätze, 7-Sitzer 6, 2-Sitzer nur den Beifahrer', () => {
  assert.equal(sitzeFuer(4).length, 4);
  assert.equal(sitzeFuer(6).length, 6);
  assert.deepEqual(sitzeFuer(1), ['beifahrer']);
  assert.ok(!sitzeFuer(3).includes('hinten_mitte'));
});

test('7-Sitzer: nach den Rücksitzen kommt die dritte Reihe', () => {
  const f = { bruder_faehrt_mit: false, plaetze_gesamt: 6 };
  const vier = ['a', 'b', 'c', 'd'].map((id, i) => buchung(id, null, i));
  const plan = sitzbelegung(f, vier);
  assert.equal(Object.values(plan).filter(Boolean).length, 4);
  assert.equal(naechsterSitz(f, vier), 'dritte_rechts');
});

test('Bruder auf dem Beifahrersitz: 2-Sitzer ist voll', () => {
  assert.equal(naechsterSitz({ bruder_faehrt_mit: true, plaetze_gesamt: 1 }, []), null);
});

test('Gespeicherter Sitz, den das Auto nicht (mehr) hat, wird neu vergeben', () => {
  const f = { bruder_faehrt_mit: false, plaetze_gesamt: 4 };
  const plan = sitzbelegung(f, [buchung('a', 'dritte_links')]);
  assert.equal(plan.dritte_links, null);
  assert.equal(plan.beifahrer?.id, 'a');
});

test('Autos: ohne Liste ein Auto aus den Einstellungen, sonst Standard- bzw. gewähltes Auto', async () => {
  const { autoListe, autoVon, standardAuto } = await import('../src/lib/auto.ts');
  const alt = { plaetze_gesamt: 4, auto_modell: 'VW Golf', auto_farbe: '#c62828' } as never;
  assert.deepEqual(autoListe(alt).map((a) => [a.name, a.plaetze, a.farbe]), [['VW Golf', 4, '#c62828']]);
  const e = {
    plaetze_gesamt: 4,
    autos: [
      { id: 'golf', name: 'VW Golf', farbe: null, plaetze: 4 },
      { id: 'bus', name: 'Mamas Bus', farbe: '#1f5bb5', plaetze: 6 },
    ],
    standard_auto_id: 'bus',
  } as never;
  assert.equal(standardAuto(e).id, 'bus');
  assert.equal(autoVon(e, { auto_id: null }).id, 'bus');
  assert.equal(autoVon(e, { auto_id: 'golf' }).id, 'golf');
  assert.equal(autoVon(e, { auto_id: 'weg' }).id, 'bus');
});
