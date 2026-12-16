// Tests der Routenplanung mit Wegpunkten: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planeRoute, einzelUmweg } from '../src/lib/route.ts';

// Gerade Linien in einem Raster: 1 Einheit = 1 km = 1 Minute
const abstand = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => Math.hypot(a.lat - b.lat, a.lng - b.lng);
const routing = {
  async matrix(p: { lat: number; lng: number }[]) {
    const km = p.map((a) => p.map((b) => abstand(a, b)));
    return { km, min: km };
  },
  async route() {
    throw new Error('nicht gebraucht');
  },
  async suche() {
    return [];
  },
};

const S = { lat: 0, lng: 0 };
const V = { lat: 0, lng: 10 }; // Wegpunkt
const H = { lat: 10, lng: 10 };

test('Normale Strecke führt über den Wegpunkt', async () => {
  const plan = await planeRoute(routing as never, [S, V, H], []);
  assert.equal(plan.basis.km, 20);
  assert.deepEqual(plan.weg, [S, V, H]);
});

test('Ziel auf der Strecke über den Wegpunkt kostet keinen Umweg', async () => {
  const u = await einzelUmweg(routing as never, [S, V, H], { lat: 0, lng: 5 });
  assert.equal(u.km, 0);
});

test('Ziel abseits wird an der günstigsten Stelle eingefügt, Wegpunkt bleibt drin', async () => {
  const Z = { lat: 5, lng: 0 };
  const plan = await planeRoute(routing as never, [S, V, H], [{ id: 'z', pos: Z }]);
  assert.ok(Math.abs(plan.umwegKm - (5 + Math.hypot(5, 10) - 10)) < 1e-9);
  assert.deepEqual(plan.weg, [S, Z, V, H]);
  assert.equal(plan.halte[0].nr, 1);
});

test('Mehrere steigen an derselben Stelle aus: Haltezeit nur einmal', async () => {
  const B = { lat: 5, lng: 0 }; // z. B. Bahnhof abseits der Strecke
  const X = { lat: 10, lng: 5 }; // anderes Ziel
  const halte = [
    { id: 'a', pos: B },
    { id: 'b', pos: B },
    { id: 'c', pos: B },
    { id: 'x', pos: X },
  ];
  const plan = await planeRoute(routing as never, [S, V, H], halte);
  const amBahnhof = plan.halte.filter((h) => h.pos === B);
  assert.equal(new Set(amBahnhof.map((h) => h.ankunftMin)).size, 1, 'alle am Bahnhof kommen gleichzeitig an');
  const x = plan.halte.find((h) => h.id === 'x')!;
  // nur 2 echte Halte → 2 Minuten Haltezeit insgesamt
  assert.ok(Math.abs(plan.gesamt.min - (plan.gesamt.km + 2)) < 1e-9);
  assert.ok(x.ankunftMin > amBahnhof[0].ankunftMin);
});

test('Gleiches Ziel: Umweg und Kosten werden gleichmäßig aufgeteilt', async () => {
  const B = { lat: 5, lng: 0 }; // Ziel abseits der Strecke
  const allein = await planeRoute(routing as never, [S, V, H], [{ id: 'a', pos: B }]);
  const zu3 = await planeRoute(routing as never, [S, V, H], ['a', 'b', 'c'].map((id) => ({ id, pos: B })));
  assert.ok(Math.abs(zu3.umwegKm - allein.umwegKm) < 1e-9, 'der Umweg selbst bleibt gleich');
  for (const h of zu3.halte) assert.ok(Math.abs(h.anteilKm - allein.umwegKm / 3) < 1e-9, 'jeder zahlt ein Drittel');
});
