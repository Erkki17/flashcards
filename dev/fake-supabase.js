// Stand-in for src/lib/supabase.js used by `npm run dev:fake`: an in-memory
// "cloud" kept in localStorage under __fake_server, so the app can be tried and
// tested without an account and without touching real data. Never in a build.
//
// In the browser console:
//   __fake.server()              the fake cloud (cards, logs, meta, calls)
//   __fake.save(server)          replace it
//   __fake.offline(true/false)   every request fails like a dropped connection
//   __fake.reset()               empty cloud and empty app storage
import { AuthRetryableFetchError } from '@supabase/supabase-js';

const KEY = '__fake_server';
const empty = () => ({ cards: [], logs: [], meta: {}, calls: [] });
const server = () => JSON.parse(localStorage.getItem(KEY) || 'null') || empty();
const save = s => localStorage.setItem(KEY, JSON.stringify(s));
const isOffline = () => localStorage.getItem('__fake_offline') === '1';
const SESSION = { user: { id: 'fake-user', email: 'testi@example.test' }, access_token: 'fake' };

window.__fake = {
  server, save,
  offline(on) { on ? localStorage.setItem('__fake_offline', '1') : localStorage.removeItem('__fake_offline'); },
  reset() { localStorage.clear(); save(empty()); localStorage.setItem('sb-fake-auth-token', '1'); },
};
if (!localStorage.getItem('sb-fake-auth-token') && !localStorage.getItem('__fake_signed_out')) {
  localStorage.setItem('sb-fake-auth-token', '1');
}

export const SUPABASE_URL = 'https://fake.invalid';
export const SUPABASE_KEY = 'fake';
export let _session = null;
export function setSession(session) { _session = session; }

const signedIn = () => !!localStorage.getItem('sb-fake-auth-token');
const listeners = new Set();
const emit = (event, session) => listeners.forEach(fn => fn(event, session));

export const sb = {
  auth: {
    async getSession() {
      if (!signedIn()) return { data: { session: null }, error: null };
      if (isOffline()) return { data: { session: null }, error: new AuthRetryableFetchError('Failed to fetch', 0) };
      return { data: { session: SESSION }, error: null };
    },
    async getUser() {
      if (isOffline()) return { data: { user: null }, error: new AuthRetryableFetchError('Failed to fetch', 0) };
      return { data: { user: { ...SESSION.user, user_metadata: server().meta } }, error: null };
    },
    async updateUser({ data }) {
      if (isOffline()) return { error: new AuthRetryableFetchError('Failed to fetch', 0) };
      const s = server(); s.meta = { ...s.meta, ...data }; s.calls.push('updateUser ' + Object.keys(data).join(',')); save(s);
      return { data: {}, error: null };
    },
    async signInWithPassword() {
      localStorage.setItem('sb-fake-auth-token', '1'); localStorage.removeItem('__fake_signed_out');
      emit('SIGNED_IN', SESSION); return { data: { session: SESSION }, error: null };
    },
    async signUp() { return this.signInWithPassword(); },
    async signOut() {
      localStorage.removeItem('sb-fake-auth-token'); localStorage.setItem('__fake_signed_out', '1');
      emit('SIGNED_OUT', null); return { error: null };
    },
    onAuthStateChange(fn) {
      listeners.add(fn);
      return { data: { subscription: { unsubscribe: () => listeners.delete(fn) } } };
    },
  },
};

const param = (path, k) => { const m = path.match(new RegExp('[?&]' + k + '=([^&]*)')); return m ? decodeURIComponent(m[1]) : null; };

export async function apiFetch(path, options = {}) {
  const method = options.method || 'GET';
  const s = server();
  s.calls.push(method + ' ' + path.split('?')[0] + (method === 'POST' ? ' n=' + [].concat(JSON.parse(options.body)).length : ''));
  save(s);
  if (isOffline()) throw new Error('Failed to fetch');
  const table = path.split('?')[0].slice(1);
  const rows = method === 'POST' ? [].concat(JSON.parse(options.body)) : [];
  const id = (param(path, 'id') || '').replace('eq.', '');
  if (table === 'cards') {
    if (method === 'GET') return s.cards;
    if (method === 'POST') {
      for (const r of rows) {
        const i = s.cards.findIndex(c => c.id === r.id);
        if (i >= 0) s.cards[i] = { ...s.cards[i], ...r }; else s.cards.push({ created_at: new Date().toISOString(), ...r });
      }
      save(s); return null;
    }
    if (method === 'DELETE') { s.cards = s.cards.filter(c => c.id !== id); save(s); return null; }
  }
  if (table === 'review_log') {
    if (method === 'GET') {
      const sorted = [...s.logs].sort((a, b) => (a.reviewed_at < b.reviewed_at ? -1 : 1));
      const limit = Math.min(+(param(path, 'limit') || 1000), 1000), offset = +(param(path, 'offset') || 0);
      return sorted.slice(offset, offset + limit);    // PostgREST caps a response at 1000 rows
    }
    if (method === 'POST') {
      const ignoreDup = options.headers?.Prefer === 'resolution=ignore-duplicates';
      for (const r of rows) {
        if (s.logs.some(l => l.id === r.id)) { if (ignoreDup) continue; throw new Error('duplicate key value violates unique constraint'); }
        s.logs.push(r);
      }
      save(s); return null;
    }
    if (method === 'DELETE') { s.logs = s.logs.filter(l => l.id !== id); save(s); return null; }
  }
  throw new Error(`fake backend: unhandled ${method} ${path}`);
}

export async function getUserId() {
  if (_session?.user?.id) return _session.user.id;
  const { data: { session } } = await sb.auth.getSession();
  _session = session;
  return session?.user?.id ?? null;
}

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
