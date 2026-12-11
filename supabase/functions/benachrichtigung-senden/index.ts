// Edge Function „benachrichtigung-senden“: schickt jede neue Benachrichtigung zusätzlich per E-Mail (Resend).
// Einrichtung: Database → Webhooks → bei INSERT auf public.benachrichtigung diese Funktion aufrufen.
// Secrets: RESEND_API_KEY, MAIL_ABSENDER (z. B. "Mitfahren <mitfahren@deine-domain.at>"), WEBHOOK_SECRET, APP_URL
import { createClient } from 'npm:@supabase/supabase-js@2';
import { json } from '../_shared/cors.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
const RESEND = Deno.env.get('RESEND_API_KEY');
const ABSENDER = Deno.env.get('MAIL_ABSENDER') ?? 'Mitfahren <onboarding@resend.dev>';
const GEHEIM = Deno.env.get('WEBHOOK_SECRET');
const APP = Deno.env.get('APP_URL') ?? '';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

Deno.serve(async (req) => {
  if (GEHEIM && req.headers.get('x-webhook-secret') !== GEHEIM) return json({ fehler: 'nicht erlaubt' }, 401);
  if (!RESEND) return json({ ok: false, grund: 'RESEND_API_KEY fehlt – nur In-App-Benachrichtigung' });
  const { record } = await req.json();
  if (!record?.user_id) return json({ ok: false });
  const { data: p } = await db.from('profil').select('email, name').eq('id', record.user_id).single();
  if (!p?.email) return json({ ok: false });
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${RESEND}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: ABSENDER,
      to: p.email,
      subject: `🚗 ${record.titel}`,
      html: `<div style="font-family:system-ui,sans-serif;font-size:16px;color:#111"><p>Hallo ${esc((p.name ?? '').split(' ')[0])},</p><p><strong>${esc(record.titel)}</strong><br>${esc(record.text)}</p>${APP ? `<p><a href="${APP}" style="color:#D62828">Zur App</a></p>` : ''}</div>`,
    }),
  });
  return json({ ok: r.ok });
});
