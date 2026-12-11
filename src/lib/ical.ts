// Minimaler iCal-Parser für WebUntis-Abos: liefert pro Tag das Unterrichtsende.
// Dieselbe Logik steckt in supabase/functions/stundenplan-import (für den täglichen Abruf).

export interface IcalTermin {
  start: Date;
  ende: Date;
  abgesagt: boolean;
}

function entfalten(text: string): string[] {
  // Zeilen, die mit Leerzeichen/Tab beginnen, gehören zur vorherigen Zeile (RFC 5545)
  return text.replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '').split(/\r?\n/);
}

function parseDatum(wert: string, params: string): Date | null {
  // 20261211T113500Z | 20261211T113500 (lokal/TZID) | 20261211 (ganztägig)
  const m = wert.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const [, y, mo, d, h = '00', mi = '00', s = '00', z] = m;
  if (z) return new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s));
  // Ohne Z: lokale Zeit (WebUntis liefert TZID=Europe/Vienna; die Nutzer sind auch dort)
  void params;
  return new Date(+y, +mo - 1, +d, +h, +mi, +s);
}

export function parseIcal(text: string): IcalTermin[] {
  const termine: IcalTermin[] = [];
  let aktuell: { start?: Date | null; ende?: Date | null; abgesagt: boolean; ganztag: boolean } | null = null;
  for (const zeile of entfalten(text)) {
    if (zeile === 'BEGIN:VEVENT') {
      aktuell = { abgesagt: false, ganztag: false };
      continue;
    }
    if (zeile === 'END:VEVENT') {
      if (aktuell?.start && aktuell.ende && !aktuell.ganztag) {
        termine.push({ start: aktuell.start, ende: aktuell.ende, abgesagt: aktuell.abgesagt });
      }
      aktuell = null;
      continue;
    }
    if (!aktuell) continue;
    const doppel = zeile.indexOf(':');
    if (doppel < 0) continue;
    const kopf = zeile.slice(0, doppel);
    const wert = zeile.slice(doppel + 1).trim();
    const [name, ...params] = kopf.split(';');
    const p = params.join(';');
    if (name === 'DTSTART') {
      aktuell.start = parseDatum(wert, p);
      if (/VALUE=DATE(?!-)/.test(p) || /^\d{8}$/.test(wert)) aktuell.ganztag = true;
    } else if (name === 'DTEND') aktuell.ende = parseDatum(wert, p);
    else if (name === 'STATUS' && wert.toUpperCase() === 'CANCELLED') aktuell.abgesagt = true;
    else if (name === 'SUMMARY' && /entf(a|ä)ll|cancel/i.test(wert)) aktuell.abgesagt = true;
  }
  return termine;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Unterrichtsende pro Datum (spätestes Ende aller nicht abgesagten Stunden). */
export function unterrichtsendeProTag(termine: IcalTermin[]): Map<string, string> {
  const ende = new Map<string, Date>();
  for (const t of termine) {
    if (t.abgesagt) continue;
    const d = t.ende;
    const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const bisher = ende.get(key);
    if (!bisher || d > bisher) ende.set(key, d);
  }
  const ergebnis = new Map<string, string>();
  for (const [k, d] of ende) ergebnis.set(k, `${pad(d.getHours())}:${pad(d.getMinutes())}`);
  return ergebnis;
}

/** Zeitraum, den die Datei abdeckt (für die Unterscheidung „kein Unterricht“ vs. „keine Daten“). */
export function abdeckung(termine: IcalTermin[]): { von: string; bis: string } | null {
  if (!termine.length) return null;
  const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const sortiert = termine.map((t) => t.start.getTime()).sort((a, b) => a - b);
  return { von: iso(new Date(sortiert[0])), bis: iso(new Date(sortiert[sortiert.length - 1])) };
}
