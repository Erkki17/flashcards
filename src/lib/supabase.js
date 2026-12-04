import { createClient } from '@supabase/supabase-js';

// ── Supabase ──────────────────────────────────────────────────────────────────

export const SUPABASE_URL = 'https://myglcqwubjkistderntl.supabase.co';
export const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im15Z2xjcXd1YmpraXN0ZGVybnRsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzgxMzUyODgsImV4cCI6MjA5MzcxMTI4OH0.x2V0VK2hLIa70bOfMdQvunMzAIjMgJGXRIvycTgdWIY';
export const sb = createClient(SUPABASE_URL, SUPABASE_KEY);

// Module-level session reference — updated by auth listener. Other modules
// read it as a live binding and set it through setSession.
export let _session = null;
export function setSession(session) { _session = session; }

// REST API helper — uses session token directly, bypasses client session issues
export async function apiFetch(path, options = {}) {
  const { data: { session } } = await sb.auth.getSession();
  if (session) _session = session;
  const headers = {
    'apikey': SUPABASE_KEY,
    'Content-Type': 'application/json',
    ...(session ? { 'Authorization': `Bearer ${session.access_token}` } : {}),
    ...(options.headers || {}),
  };
  const res = await fetch(`${SUPABASE_URL}/rest/v1${path}`, { ...options, headers });
  if (res.status === 204 || res.status === 201) return null;
  if (!res.ok) {
    const err = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error(err.message || res.statusText);
  }
  return res.json();
}
export async function getUserId() {
  if (_session?.user?.id) return _session.user.id;
  const { data: { session } } = await sb.auth.getSession();
  _session = session;
  return session?.user?.id ?? null;
}
// Every row of a PostgREST query. Supabase caps one response at 1000 rows, so a
// single request silently truncated the review log once it outgrew that.
export async function apiFetchAll(path, pageSize = 1000) {
  const all = [];
  for (let offset = 0; ; offset += pageSize) {
    const rows = await apiFetch(`${path}&limit=${pageSize}&offset=${offset}`);
    if (!rows) break;
    all.push(...rows);
    if (rows.length < pageSize) break;
  }
  return all;
}
