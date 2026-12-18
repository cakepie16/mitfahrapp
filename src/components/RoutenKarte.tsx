'use client';

// Karte mit normaler Route (grau) und aktueller Route über alle Halte (rot), Leaflet + OpenStreetMap.
import { useEffect, useRef, useState } from 'react';
import type { LatLng } from '@/lib/types';
import type { Routing } from '@/lib/routing';
import { initialen } from '@/lib/logic';

export interface KartenHalt {
  id: string;
  pos: LatLng;
  name: string;
  bild: string | null;
  vorschau?: boolean;
}

interface Props {
  routing: Routing;
  weg: LatLng[]; // normale Strecke: Schule, Wegpunkte, Zuhause
  reihenfolge: LatLng[] | null; // geplante Strecke mit allen Halten (aus dem Routenplan)
  halte: KartenHalt[]; // in optimierter Reihenfolge
  hoehe?: number;
  startName?: string; // ohne Angabe: Schule
}

const SCHULE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10 12 5l9 5-9 5z"/><path d="M7 12.5V17c3 2 7 2 10 0v-4.5"/></svg>';
const START = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M6 21V4"/><path d="M6 4h11l-2.5 4L17 12H6"/></svg>';
const HAUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M4 11 12 4l8 7"/><path d="M6 10v10h12V10"/></svg>';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function RoutenKarte({ routing, weg, reihenfolge, halte, hoehe = 230, startName }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const karte = useRef<import('leaflet').Map | null>(null);
  const ebene = useRef<import('leaflet').LayerGroup | null>(null);
  const [sichtbar, setSichtbar] = useState(false);
  const [fehler, setFehler] = useState(false);
  const schluessel = JSON.stringify([weg, reihenfolge, halte.map((h) => [h.id, h.pos, h.bild, h.vorschau])]);

  // Erst laden, wenn die Karte ins Bild scrollt (schnellere Fahrtenübersicht)
  useEffect(() => {
    if (!box.current) return;
    const io = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && setSichtbar(true), { rootMargin: '200px' });
    io.observe(box.current);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!sichtbar || !box.current) return;
    let abbruch = false;
    (async () => {
      const L = (await import('leaflet')).default;
      if (abbruch || !box.current) return;
      if (!karte.current) {
        karte.current = L.map(box.current, { zoomControl: false, attributionControl: true, scrollWheelZoom: false });
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 18,
          attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
        }).addTo(karte.current);
        ebene.current = L.layerGroup().addTo(karte.current);
      }
      const k = karte.current;
      const g = ebene.current!;
      const [w, folge] = JSON.parse(schluessel) as [LatLng[], LatLng[] | null];
      const s = w[0];
      const e = w[w.length - 1];
      const punkte = folge ?? [s, ...halte.map((h) => h.pos), e];
      try {
        const [basis, aktuell] = await Promise.all([routing.route(w), halte.length ? routing.route(punkte) : Promise.resolve(null)]);
        if (abbruch) return;
        g.clearLayers();
        L.polyline(basis.geometrie, { color: '#8a8c92', weight: 6, opacity: 0.7, lineCap: 'round' }).addTo(g);
        if (aktuell) {
          L.polyline(aktuell.geometrie, { color: '#ffffff', weight: 8, opacity: 0.9, lineCap: 'round' }).addTo(g);
          L.polyline(aktuell.geometrie, { color: '#D62828', weight: 5, opacity: 0.95, lineCap: 'round', dashArray: halte.some((h) => h.vorschau) ? '1 9' : undefined }).addTo(g);
        }
        const ort = (pos: LatLng, svg: string, titel: string) =>
          L.marker([pos.lat, pos.lng], {
            icon: L.divIcon({ className: '', html: `<div class="ort-marker" title="${esc(titel)}">${svg}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] }),
            title: titel,
          }).addTo(g);
        ort(s, startName ? START : SCHULE, startName ?? 'Schule');
        ort(e, HAUS, 'Zuhause (Fahrer)');
        halte.forEach((h, i) => {
          const bild = h.bild ? `background-image:url('${h.bild.replace(/'/g, '%27')}')` : '';
          const html = `<div class="halt-marker"><div class="bild" style="${bild};${h.vorschau ? 'border-style:dashed' : ''}">${h.bild ? '' : esc(initialen(h.name))}</div><div class="name">${i + 1}. ${esc(h.name)}</div></div>`;
          L.marker([h.pos.lat, h.pos.lng], { icon: L.divIcon({ className: '', html, iconSize: [80, 56], iconAnchor: [40, 20] }), title: h.name, zIndexOffset: 500 }).addTo(g);
        });
        const grenzen = L.latLngBounds([...(aktuell ?? basis).geometrie, ...basis.geometrie]);
        k.fitBounds(grenzen, { padding: [28, 28] });
        setFehler(!!(basis.geschaetzt || aktuell?.geschaetzt));
      } catch (err) {
        console.warn(err);
        setFehler(true);
      }
    })();
    return () => {
      abbruch = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sichtbar, schluessel, routing]);

  useEffect(
    () => () => {
      karte.current?.remove();
      karte.current = null;
    },
    [],
  );

  return (
    <div>
      <div ref={box} className="routenkarte" style={{ height: hoehe }} aria-label="Karte mit der Route" role="img" />
      {fehler && <p className="klein leise" style={{ marginTop: 4 }}>Routing-Dienst gerade nicht erreichbar – Linien sind nur geschätzt.</p>}
    </div>
  );
}
