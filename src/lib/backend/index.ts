import type { Backend } from './types';
import { supabaseBackend } from './supabase';

export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || '';

let instanz: Backend | null = null;

/** Verbindung zu Supabase – null, solange die Zugangsdaten fehlen. */
export function backend(): Backend | null {
  if (instanz) return instanz;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || url.includes('dein-projekt')) return null;
  instanz = supabaseBackend(url, key, BASE_PATH);
  return instanz;
}

export * from './types';
