# Mitfahren – Web-App für die Heimfahrt von der Schule

Mitschüler buchen freie Plätze im Auto, der Fahrer nimmt Anfragen an oder lehnt sie ab. Die App plant die Route,
rechnet Umweg und Extrakosten aus und führt Statistiken. Grundlage ist `Spezifikation Mitfahr-App.md`.

**Technik:** Next.js (statischer Export, PWA) · Supabase (PostgreSQL, Row Level Security, Google-Login, Storage,
Edge Functions) · OpenRouteService · Leaflet + OpenStreetMap · GitHub Pages. Alles in Gratis-Plänen (0 € pro Monat).

## Einrichten (ca. 30 Minuten)

### 1. Supabase-Projekt

1. Auf <https://supabase.com> kostenlos registrieren, **New project** anlegen (Region: Frankfurt). Keine Zahlungsart
   hinterlegen.
2. **SQL Editor** → Inhalt von `supabase/migrations/0001_schema.sql` einfügen → **Run**.
   Danach genauso `supabase/migrations/0002_rechte.sql` (Zugriffsrechte für die Data API – sonst „permission denied for table profil“)
   sowie `0003_rueckfrage.sql` (Nachrichten des Fahrers zu Anfragen) `0004_wegpunkte.sql` (feste Strecke) `0005_bahnhof.sql` (genaue Bahnhof-Koordinaten) `0006_sicherheit.sql` (Sicherheit, nur Google-Konten) `0007_pause.sql` (Pause/Ferien) `0008_fahrtbewertung.sql` (Mitfahrer bewerten die Fahrt) `0009_kofferraum.sql` (Kofferraum-Scherz) `0010_auto.sql` (Sitzanzahl, Modell, Farbe) `0011_autos.sql` (mehrere Autos, Auto pro Fahrt) `0012_fahrer.sql` (mehrere Fahrer) `0013_fahrt_bilder.sql` (Fotos von der Fahrt) und `0014_startort.sql` (woanders losfahren) ausführen. Vor großen Änderungen mit `supabase/sicherung.sql` alle Daten sichern.
3. Danach `supabase/admin.local.sql` ausführen. Sie trägt deine Admin-E-Mail serverseitig ein. Die Datei steht in
   `.gitignore` und kommt nicht ins öffentliche Repository. Die Vorlage dafür ist `admin.sql.example`.
4. **Project Settings → API**: `Project URL` und `anon public` Key notieren.

### 2. Google-Login

1. In der [Google Cloud Console](https://console.cloud.google.com/) ein Projekt anlegen → **APIs & Services →
   OAuth consent screen** (External, App-Name „Mitfahren“) → **Credentials → Create OAuth client ID** (Web
   application).
2. Bei *Authorized redirect URIs* eintragen: `https://<dein-projekt>.supabase.co/auth/v1/callback`
3. In Supabase: **Authentication → Sign In / Providers → Google** aktivieren, Client-ID und Secret eintragen.
4. **Authentication → URL Configuration**: *Site URL* = deine App-Adresse (z. B.
   `https://<name>.github.io/<repo>/`), unter *Redirect URLs* zusätzlich `http://localhost:3000/**` eintragen.

### 3. Routing (OpenRouteService)

1. Auf <https://openrouteservice.org/dev/#/signup> kostenlos registrieren und einen API-Key erzeugen.
2. Mit der [Supabase CLI](https://supabase.com/docs/guides/cli) die Edge Functions hochladen:

```bash
npx supabase login
npx supabase link --project-ref <dein-projekt>
npx supabase secrets set ORS_API_KEY=<dein-ors-key>
npx supabase functions deploy routing
npx supabase functions deploy stundenplan-import
```

Der Schlüssel liegt nur in Supabase, nie im Code. Ohne Edge Function weicht die App auf öffentliche Dienste
(OSRM, Photon) aus.

### 4. Lokal mit echter Datenbank

`npm install`, dann `.env.example` nach `.env.local` kopieren, URL + anon-Key eintragen und `npm run dev` starten.
Melde dich mit deinem Google-Konto an. Du bist automatisch Fahrer (Admin). Unter **Einstellungen**
Schuladresse, Heimadresse und Stundenplan eintragen und unter **Profil** ein Bild hochladen.
Prüfe auch das Standardziel „Bahnhof Marchtrenk“: Die hinterlegten Koordinaten sind nur ungefähr, einmal über
die Adresssuche neu wählen.

### 5. Veröffentlichen auf GitHub Pages

1. Öffentliches Repository auf GitHub anlegen und den Code hochladen (`git init`, `git add .`, `git commit`,
   `git push`).
2. Im Repository: **Settings → Pages → Source: GitHub Actions**.
3. **Settings → Secrets and variables → Actions → Variables**: `SUPABASE_URL` und `SUPABASE_ANON_KEY` anlegen.
4. Bei jedem Push auf `main` baut `.github/workflows/deploy.yml` die App und veröffentlicht sie unter
   `https://<name>.github.io/<repo>/`. Diese Adresse in Supabase als *Site URL* eintragen (siehe 2.4).
5. Am Handy öffnen → „Zum Startbildschirm hinzufügen“.

### Optional

- **WebUntis-Stundenplan:** In WebUntis unter „Mein Stundenplan → Abonnieren“ den iCal-Link kopieren und in der
  App unter *Einstellungen → Stundenpläne* eintragen (für dich und deinen Bruder). Die App lädt ihn alle 12
  Stunden neu, sobald du die Fahrer-Ansicht öffnest. Alternativ eine `.ics`-Datei hochladen oder den Wochenplan
  von Hand pflegen.
- **Hintergrund-Jobs:** `supabase/cron.sql` aktiviert pg_cron-Jobs: Fahrten abschließen, Adressen nach 12 Monaten
  löschen und den Stundenplan täglich laden. Die App erledigt das sonst beim Öffnen der Fahrer-Ansicht.
- **E-Mail-Benachrichtigungen:** Bei <https://resend.com> registrieren (gratis, mit eigener Domain an alle
  Adressen), dann:
  ```bash
  npx supabase secrets set RESEND_API_KEY=... MAIL_ABSENDER="Mitfahren <mitfahren@deine-domain.at>" WEBHOOK_SECRET=<zufall> APP_URL=https://<name>.github.io/<repo>/
  npx supabase functions deploy benachrichtigung-senden
  ```
  Anschließend in Supabase unter **Database → Webhooks** einen Webhook anlegen: Tabelle `benachrichtigung`,
  Ereignis *Insert*, Ziel die Edge Function `benachrichtigung-senden`, HTTP-Header
  `x-webhook-secret: <zufall>`. Ohne E-Mail gibt es die Benachrichtigungen in der App (Glocke) und, wenn
  erlaubt, als Handy-Benachrichtigung, solange die App geöffnet ist.
- **Ferien:** Supabase pausiert Gratis-Projekte nach einer Woche ohne Nutzung. Vor Ferienende im Dashboard auf
  *Restore project* klicken.

## Projektstruktur

| Pfad | Inhalt |
| --- | --- |
| `src/app/` | Seiten: Fahrten, Statistik und Profil für Mitfahrer; `admin/` für den Fahrer |
| `src/components/` | Startanimation, Sitzplan (SVG), Routenkarte, Buchungsdialog, Diagramm, Dosen … |
| `src/lib/logic.ts` | Fachregeln: freie Plätze, Sitzvergabe, Zuverlässigkeit, Punkte, Fristen, Kosten |
| `src/lib/route.ts` | Optimierte Reihenfolge der Halte, Umwege, Kostenaufteilung |
| `src/lib/admin.ts` | Fahrer-Aktionen und automatische Pflege (Vorschläge, Bruder-Regel, Abschluss) |
| `src/lib/backend/` | Datenzugriff auf Supabase |
| `supabase/migrations/` | Tabellen, Row Level Security, serverseitige Regeln (Buchen, Zurückziehen, Warteliste) |
| `supabase/functions/` | Edge Functions: Routing, WebUntis-Import, E-Mail |
| `tests/` | Tests der Fachregeln (`npm test`) |

## Sicherheit und Datenschutz

- **Admin-Rolle:** hängt an der E-Mail-Adresse in der Tabelle `admin_config`. Die Tabelle kann nur der
  Datenbank-Besitzer ändern, aus der App heraus geht das nicht.
- **Sterne-Bewertungen:** liegen in einer eigenen Tabelle, die nur der Admin lesen darf. Mitfahrer sehen fremde
  Buchungen nur über die Funktion `fahrt_teilnehmer()`, ohne Adressen, Nachrichten und Punkte.
- **Buchen, Zurückziehen und Warteliste:** laufen über SQL-Funktionen. Fristen, maximaler Umweg und freie Plätze
  werden serverseitig geprüft.
- **Profilbilder:** liegen in einem privaten Storage-Bucket. Sichtbar sind sie nur für freigeschaltete Konten,
  und zwar über kurzlebige signierte Links.
- **Konto löschen:** Mitfahrer löschen ihr Konto im Profil selbst. Ihre vergangenen Fahrten bleiben anonym (km,
  €) in der Statistik.
