import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newCard, sm2 } from './srs.js';
import { dateStr } from './progress.js';
import {
  capIntervalsOnce, dbDeleteReviewLog, dbLoadReviewStats, dbLogReview, dbSaveCard, flushOutbox,
  loadAccountMeta, loadOutbox, mergeCloudCards, syncDecks,
} from './sync.js';

// The same in-memory backend `npm run dev:fake` runs on
vi.mock('./supabase.js', () => import('../../dev/fake-supabase.js'));
const fake = () => window.__fake;
const D = 86400000;

beforeEach(() => fake().reset());
afterEach(() => { fake().offline(false); vi.useRealTimers(); });

const logEntry = (o = {}) => ({ id: crypto.randomUUID(), cardId: 'c1', reviewedAt: Date.now(), rating: 3, state: 'review', direction: 'en-fi', elapsedDays: 3, ...o });

describe('outbox', () => {
  it('a failed save and log wait in the outbox and are sent by the next flush', async () => {
    const card = newCard('equity', 'oma pääoma');
    fake().offline(true);
    await dbSaveCard(card);
    await dbLogReview(logEntry({ cardId: card.id }));
    expect(loadOutbox()).toMatchObject({ cards: [String(card.id)], logs: [{ cardId: card.id }] });

    fake().offline(false);
    const reviewed = sm2(card, 4);                     // changed again before the flush
    const left = await flushOutbox([reviewed]);
    expect(left).toEqual({ cards: [], deletes: [], logs: [] });
    expect(fake().server().cards[0]).toMatchObject({ id: card.id, interval: 1, review_count: 1 });
    expect(fake().server().logs).toHaveLength(1);
  });

  it('a log row whose first send got through is not sent twice', async () => {
    const e = logEntry();
    await dbLogReview(e);                              // reached the server
    const o = loadOutbox(); o.logs.push(e); localStorage.setItem('flashcards_outbox_v1', JSON.stringify(o));
    await flushOutbox([]);
    expect(fake().server().logs).toHaveLength(1);
    expect(loadOutbox().logs).toEqual([]);
  });

  it('everything stays queued while offline', async () => {
    fake().offline(true);
    const card = newCard('a', 'b');
    await dbSaveCard(card);
    await dbLogReview(logEntry());
    const left = await flushOutbox([card]);
    expect(left.cards).toEqual([String(card.id)]);
    expect(left.logs).toHaveLength(1);
    expect(loadOutbox()).toEqual(left);
  });

  it('a queued card that is gone from this device is dropped', async () => {
    fake().offline(true);
    await dbSaveCard(newCard('a', 'b'));
    fake().offline(false);
    expect((await flushOutbox([])).cards).toEqual([]);
  });

  it('undoing a review that never left the device just drops it from the outbox', async () => {
    fake().offline(true);
    const e = logEntry();
    await dbLogReview(e);
    const calls = fake().server().calls.length;
    await dbDeleteReviewLog(e.id);
    expect(loadOutbox().logs).toEqual([]);
    expect(fake().server().calls.length).toBe(calls);   // no request made
  });
});

describe('mergeCloudCards', () => {
  const cloud = (id, o = {}) => ({ id, front: id, interval: 5, lastReview: 1000, ...o });

  it('the cloud wins by default', () => {
    const { merged, newer } = mergeCloudCards([cloud('a', { interval: 9 })], [cloud('a', { interval: 5 })], { cards: [], deletes: [] });
    expect(merged[0].interval).toBe(9);
    expect(newer).toEqual([]);
  });

  it('a pending local change wins, even for a card the cloud has never seen', () => {
    const { merged } = mergeCloudCards([cloud('a')], [cloud('a', { interval: 99 }), cloud('b')], { cards: ['a', 'b'], deletes: [] });
    expect(merged.map(c => [c.id, c.interval])).toEqual([['a', 99], ['b', 5]]);
  });

  it('a card reviewed here after the cloud copy keeps the local version and is resent', () => {
    const { merged, newer } = mergeCloudCards([cloud('a', { lastReview: 1000 })], [cloud('a', { lastReview: 2000, interval: 1 })], { cards: [], deletes: [] });
    expect(merged[0].interval).toBe(1);
    expect(newer.map(c => c.id)).toEqual(['a']);
  });

  it('a pending delete hides the card', () => {
    const { merged } = mergeCloudCards([cloud('a'), cloud('b')], [], { cards: [], deletes: ['a'] });
    expect(merged.map(c => c.id)).toEqual(['b']);
  });
});

describe('dbLoadReviewStats', () => {
  it('reads past the 1000-row page, counts local days and adds unsent reviews', async () => {
    const s = fake().server();
    const at = (daysAgo, i) => { const d = new Date(); d.setDate(d.getDate() - daysAgo); d.setHours(12, 0, i % 60, 0); return d.toISOString(); };
    for (let i = 0; i < 1500; i++) {
      s.logs.push({ id: 'L' + i, card_id: 'c', reviewed_at: at(i < 700 ? 2 : 1, i), rating: i % 10 ? 3 : 1,
                    state: i % 5 ? 'review' : 'new', elapsed_days: i % 2 ? 30 : 3 });
    }
    fake().save(s);
    fake().offline(true); await dbLogReview(logEntry({ state: 'new' })); fake().offline(false);

    const { history, retention } = await dbLoadReviewStats();
    expect(fake().server().calls.filter(c => c.startsWith('GET /review_log'))).toHaveLength(2);
    expect(history[dateStr(-2)].reviewed).toBe(700);
    expect(history[dateStr(-1)].reviewed).toBe(800);
    expect(history[dateStr(0)]).toEqual({ reviewed: 1, correct: 1, newCards: 1 });
    expect(retention.logged).toBe(1501);
    // Only scheduled reviews count: 4 in 5 rows are 'review'
    expect(retention.mature + retention.young).toBe(1200);
  });
});

describe('syncDecks', () => {
  const local = [
    { id: 'rahoitus', name: 'Rahoitus' },
    { id: 'espanja', name: 'Espanja', lang: 'es' },
    { id: 'orpo', name: '📁 Orpo', adopted: true, updatedAt: 0 },
  ];

  it('archives Spanish once, stores real decks only, and merges another device', async () => {
    let merged = await syncDecks(local, await loadAccountMeta());
    expect(merged.find(d => d.id === 'espanja').archived).toBe(true);
    let meta = fake().server().meta;
    expect(meta.esArchived).toBe(true);
    expect(meta.decks.map(d => d.id)).toEqual(['rahoitus', 'espanja']);

    // Restored on another device later: stays restored here
    meta.decks = meta.decks.map(d => d.id === 'espanja' ? { ...d, archived: false, updatedAt: Date.now() + 1000 } : d);
    fake().save({ ...fake().server(), meta });
    merged = await syncDecks(merged, await loadAccountMeta());
    expect(merged.find(d => d.id === 'espanja').archived).toBe(false);
  });

  it('a deletion on another device removes the deck here', async () => {
    const s = fake().server(); s.meta = { esArchived: true, deckTombstones: { rahoitus: Date.now() } }; fake().save(s);
    const merged = await syncDecks(local, await loadAccountMeta());
    expect(merged.map(d => d.id)).not.toContain('rahoitus');
  });

  it('returns null when the account cannot be reached', async () => {
    fake().offline(true);
    expect(await syncDecks(local)).toBeNull();
  });
});

describe('capIntervalsOnce', () => {
  it('caps long intervals at 30 days, spread over the month, once per account', async () => {
    const now = Date.now();
    const cards = [
      { id: 'long', interval: 120, nextReview: now + 100 * D },
      { id: 'soon', interval: 90, nextReview: now + 2 * D },
      { id: 'short', interval: 10, nextReview: now + 10 * D },
    ];
    const capped = await capIntervalsOnce(cards, await loadAccountMeta());
    const byId = Object.fromEntries(capped.map(c => [c.id, c]));
    expect(byId.long.interval).toBe(30);
    expect(byId.long.nextReview).toBeLessThanOrEqual(now + 30 * D);
    expect(byId.soon.nextReview).toBe(now + 2 * D);     // never pushed later
    expect(byId.short).toBe(cards[2]);
    expect(fake().server().cards.map(c => c.id).sort()).toEqual(['long', 'soon']);
    expect(fake().server().meta.intervalCap2026).toBe(true);

    expect(await capIntervalsOnce(cards, await loadAccountMeta())).toBe(cards);
  });
});
