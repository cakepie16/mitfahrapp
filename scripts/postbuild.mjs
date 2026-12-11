// Next.js legt beim statischen Export die Vorlade-Dateien in Unterordnern ab
// (z. B. admin/__next.admin/fahrten/__PAGE__.txt), der Browser fragt aber nach
// admin/fahrten/__next.admin.fahrten.__PAGE__.txt. GitHub Pages kann nicht umleiten,
// also legen wir zusätzlich eine flache Kopie an.
import { cpSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const OUT = 'out';
let n = 0;
function gehe(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name.startsWith('__next.')) flach(dir, p);
      else if (name !== '_next') gehe(p);
    }
  }
}
function flach(seitenOrdner, ordner) {
  for (const name of readdirSync(ordner)) {
    const p = join(ordner, name);
    if (statSync(p).isDirectory()) flach(seitenOrdner, p);
    else {
      const ziel = join(seitenOrdner, relative(seitenOrdner, p).split(sep).join('.'));
      cpSync(p, ziel);
      n++;
    }
  }
}
gehe(OUT);
console.log(`postbuild: ${n} Vorlade-Dateien kopiert`);
