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
