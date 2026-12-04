// Everything that talks to Supabase: cards, the review log, the outbox for
// writes that failed, deck sync through user_metadata, one-off migrations.
import { loadDeckTombs, mergeDecks, saveDeckTombs } from './decks.js';
import { dayKey } from './progress.js';
import { MATURE_DAYS } from './srs.js';
import { apiFetch, apiFetchAll, getUserId, sb } from './supabase.js';

// ── Outbox ────────────────────────────────────────────────────────────────────
// Writes that fail (offline, expired session) wait here and are retried before
// the next load from the cloud. Without it that load overwrote newer local
// progress with the stale cloud copy, and offline reviews were lost.
export const OUTBOX_KEY = 'flashcards_outbox_v1';
export function loadOutbox() {
  try { return { cards: [], deletes: [], logs: [], ...JSON.parse(localStorage.getItem(OUTBOX_KEY) || '{}') }; }
  catch { return { cards: [], deletes: [], logs: [] }; }
}
export function saveOutbox(o) { localStorage.setItem(OUTBOX_KEY, JSON.stringify(o)); }
export function queueOutbox(kind, item) {
  const o = loadOutbox();
  if (kind === 'logs') o.logs.push(item);
  else if (!o[kind].includes(item)) o[kind].push(item);
  if (kind === 'deletes') o.cards = o.cards.filter(id => id !== item);
  saveOutbox(o);
}

export function cardRow(card, uid) {
  return {
    id: String(card.id), user_id: uid,
    front: card.front, back: card.back,
    example: card.example || null,
    deck: card.deck || 'yleinen',
    stage: card.stage || 1,
    interval: card.interval, repetitions: card.repetitions,
    ease_factor: card.easeFactor, next_review: card.nextReview,
    lapses: card.lapses || 0,
    review_count: card.reviewCount || 0,
    last_review: card.lastReview || null,
  };
}
export function logRow(entry, uid) {
  return {
    id: entry.id,
    user_id: uid,
    card_id: String(entry.cardId),
    reviewed_at: new Date(entry.reviewedAt).toISOString(),
    rating: entry.rating,
    state: entry.state,
    direction: entry.direction,
    elapsed_days: entry.elapsedDays,
  };
}
export async function upsertCards(cards, uid) {
  if (cards.length === 0) return;
  await apiFetch('/cards', {
    method: 'POST',
    headers: { 'Prefer': 'resolution=merge-duplicates' },
    body: JSON.stringify(cards.map(c => cardRow(c, uid))),
  });
}

// Supabase DB helpers (fire-and-forget — components don't need to await)
export async function dbSaveCard(card) {
  const uid = await getUserId();
  try {
    if (!uid) throw new Error('ei istuntoa');
    await upsertCards([card], uid);
  } catch(e) {
    console.error('dbSaveCard:', e.message);
    queueOutbox('cards', String(card.id));
  }
}

export async function dbDeleteCard(id) {
  const uid = await getUserId();
  try {
    if (!uid) throw new Error('ei istuntoa');
    await apiFetch(`/cards?id=eq.${encodeURIComponent(String(id))}&user_id=eq.${uid}`, {
      method: 'DELETE',
    });
  } catch(e) {
    console.error('dbDeleteCard:', e.message);
    queueOutbox('deletes', String(id));
  }
}

// Sends everything the outbox holds. Cards go as their current local state, so
// a card changed twice offline is sent once. Duplicate log ids are ignored: a
// row whose first send succeeded but whose reply was lost is not an error.
// Returns the ids still pending, which the caller must not overwrite.
export async function flushOutbox(localCards) {
  const o = loadOutbox();
  if (!o.cards.length && !o.deletes.length && !o.logs.length) return o;
  const uid = await getUserId();
  if (!uid) return o;
  const left = { cards: [], deletes: [], logs: [] };
  const byId = new Map(localCards.map(c => [String(c.id), c]));
  const pendingCards = o.cards.map(id => byId.get(id)).filter(Boolean);
  try { await upsertCards(pendingCards, uid); }
  catch(e) { console.error('flush cards:', e.message); left.cards = pendingCards.map(c => String(c.id)); }
  for (const id of o.deletes) {
    try { await apiFetch(`/cards?id=eq.${encodeURIComponent(id)}&user_id=eq.${uid}`, { method: 'DELETE' }); }
    catch(e) { left.deletes.push(id); }
  }
  if (o.logs.length) {
    try {
      await apiFetch('/review_log', {
        method: 'POST',
        headers: { 'Prefer': 'resolution=ignore-duplicates' },
        body: JSON.stringify(o.logs.map(e => logRow(e, uid))),
      });
    } catch(e) { console.error('flush logs:', e.message); left.logs = o.logs; }
  }
  saveOutbox(left);
  return left;
}

// The cloud copy is the source of truth, except for
//  - changes still waiting in the outbox (pending.cards / pending.deletes), and
//  - cards reviewed on this device after the cloud copy was written, e.g. a
//    rating made while the load was under way.
// Both keep the local version. `newer` lists the second kind, which the caller
// sends to the cloud. lastReview only ever grows (sm2 sets it; undo restores the
// earlier value and writes it to the cloud too), so a later local review is
// never stale.
export function mergeCloudCards(dbCards, localCards, pending) {
  const localById = new Map(localCards.map(c => [String(c.id), c]));
  const keepLocal = new Set(pending.cards.filter(id => localById.has(id)));
  const newer = dbCards
    .map(c => [c, localById.get(String(c.id))])
    .filter(([c, l]) => l && !keepLocal.has(String(c.id)) && (l.lastReview || 0) > (c.lastReview || 0))
    .map(([, l]) => l);
  for (const l of newer) keepLocal.add(String(l.id));
  const deleted = new Set(pending.deletes);
  const inDb    = new Set(dbCards.map(c => String(c.id)));
  const merged  = dbCards
    .filter(c => !deleted.has(String(c.id)))
    .map(c => keepLocal.has(String(c.id)) ? localById.get(String(c.id)) : c);
  for (const id of keepLocal) if (!inDb.has(id)) merged.push(localById.get(id));
  return { merged, newer };
}

export async function dbLoadCards() {
  try {
    const data = await apiFetch('/cards?select=*&order=created_at');
    return { cards: (data || []).map(r => ({
      id: r.id, front: r.front, back: r.back,
      example: r.example || null,
      deck: r.deck || 'yleinen',
      stage: r.stage || 1,
      interval: r.interval, repetitions: r.repetitions,
      easeFactor: r.ease_factor, nextReview: r.next_review,
      lapses: r.lapses ?? 0,
      reviewCount: r.review_count ?? 0,
      lastReview: r.last_review ?? null,
    })), errorMsg: null };
  } catch(e) {
    console.error('dbLoadCards:', e.message);
    return { cards: null, errorMsg: e.message };
  }
}

// ── Per-review log ────────────────────────────────────────────────────────────
// One row per review. This is the data FSRS needs to derive stability and
// difficulty later — it cannot be backfilled, so it is written from day one.
// It is also the single source of the day totals and the streak, so every
// device shows the same numbers. Ratings use FSRS_RATING (srs.js).
export async function dbLogReview(entry) {
  const uid = await getUserId();
  try {
    if (!uid) throw new Error('ei istuntoa');
    await apiFetch('/review_log', { method: 'POST', body: JSON.stringify(logRow(entry, uid)) });
  } catch(e) {
    console.error('dbLogReview:', e.message);
    queueOutbox('logs', entry);
  }
}

// Undo removes the rating, so the log row must go too or the history lies.
export async function dbDeleteReviewLog(id) {
  if (!id) return;
  const o = loadOutbox();
  if (o.logs.some(e => e.id === id)) {          // never sent — just drop it
    saveOutbox({ ...o, logs: o.logs.filter(e => e.id !== id) });
    return;
  }
  const uid = await getUserId();
  if (!uid) return;
  try {
    await apiFetch(`/review_log?id=eq.${encodeURIComponent(id)}&user_id=eq.${uid}`, {
      method: 'DELETE',
    });
  } catch(e) { console.error('dbDeleteReviewLog:', e.message); }
}

// Both come from the review log, plus reviews still waiting in the outbox. The
// old study_history table is no longer read: every review was written to it
// twice (since May), so its counts can't be trusted.
export async function dbLoadReviewStats() {
  const uid = await getUserId();
  if (!uid) return null;
  try {
    const rows = await apiFetchAll(
      `/review_log?user_id=eq.${uid}&select=id,reviewed_at,rating,state,elapsed_days&order=reviewed_at`
    );
    const sent = new Set(rows.map(r => r.id));
    for (const e of loadOutbox().logs) {
      if (!sent.has(e.id)) rows.push({ reviewed_at: e.reviewedAt, rating: e.rating, state: e.state, elapsed_days: e.elapsedDays });
    }
    const history = {};
    const retention = { mature: 0, matureOk: 0, young: 0, youngOk: 0, logged: rows.length };
    for (const r of rows) {
      const k = dayKey(new Date(r.reviewed_at));
      const d = history[k] || (history[k] = { reviewed: 0, correct: 0, newCards: 0 });
      const ok = r.rating >= 3;
      d.reviewed++;
      if (ok) d.correct++;
      if (r.state === 'new') d.newCards++;
      // Only scheduled reviews say anything about retention: a first sighting
      // doesn't, and a cram or relearn answer wasn't due when it was asked.
      if (r.state !== 'review') continue;
      if (r.elapsed_days >= MATURE_DAYS) { retention.mature++; if (ok) retention.matureOk++; }
      else if (r.elapsed_days >= 1)      { retention.young++;  if (ok) retention.youngOk++;  }
    }
    return { history, retention };
  } catch(e) { console.error('dbLoadReviewStats:', e.message); return null; }
}

export async function loadAccountMeta() {
  try {
    const { data, error } = await sb.auth.getUser();   // server copy, not the cached token
    if (error || !data?.user) return null;
    return data.user.user_metadata || {};
  } catch { return null; }
}

// Merges this device's decks into the account's and saves the result to both.
// Returns the merged list, or null when the account can't be reached.
export async function syncDecks(localDecks, meta) {
  meta = meta || await loadAccountMeta();
  if (!meta) return null;
  const tombs = { ...(meta.deckTombstones || {}) };
  for (const [id, t] of Object.entries(loadDeckTombs())) tombs[id] = Math.max(tombs[id] || 0, t);
  let merged = mergeDecks(meta.decks || [], localDecks, tombs);
  const patch = {};
  // Spanish study has ended: archive every Spanish deck once per account. A deck
  // restored later carries a newer updatedAt and stays restored on every device.
  if (!meta.esArchived) {
    const now = Date.now();
    merged = merged.map(d => d.lang === 'es' && !d.archived ? { ...d, archived: true, updatedAt: now } : d);
    patch.esArchived = true;
  }
  // Placeholders adopted from cards stay on this device; the real deck syncs
  const toStore = merged.filter(d => !d.adopted);
  if (JSON.stringify(toStore) !== JSON.stringify(meta.decks || [])) patch.decks = toStore;
  if (JSON.stringify(tombs) !== JSON.stringify(meta.deckTombstones || {})) patch.deckTombstones = tombs;
  if (Object.keys(patch).length > 0) {
    const { error } = await sb.auth.updateUser({ data: patch });
    if (error) { console.error('syncDecks:', error.message); return merged; }
  }
  saveDeckTombs(tombs);
  return merged;
}

// One-off, once per account: cap every interval at 30 days. Until this release
// sessions pulled in cards that weren't due and each early "Oikein" stretched
// the interval, so long intervals can't be trusted. Spread over the next 30
// days so they don't all fall due at once; a remembered card grows from 30.
export const INTERVAL_CAP_DAYS = 30;
export async function capIntervalsOnce(cards, meta) {
  if (!meta || meta.intervalCap2026) return cards;
  const now = Date.now(), D = 86400000;
  const changed = [];
  const capped = cards.map(c => {
    if (!(c.interval > INTERVAL_CAP_DAYS)) return c;
    let h = 0;
    for (const ch of String(c.id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const u = { ...c, interval: INTERVAL_CAP_DAYS,
                nextReview: Math.min(c.nextReview, now + (1 + h % INTERVAL_CAP_DAYS) * D) };
    changed.push(u);
    return u;
  });
  try {
    await upsertCards(changed, await getUserId());
  } catch(e) { console.error('capIntervalsOnce:', e.message); return cards; }
  const { error } = await sb.auth.updateUser({ data: { intervalCap2026: true } });
  if (error) console.error('capIntervalsOnce flag:', error.message);
  return capped;
}
