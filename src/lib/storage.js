// This device's copy of the cards and small UI preferences, in localStorage.
export const STORAGE_KEY   = 'flashcards_v1';
export const DIRECTION_KEY = 'flashcards_direction';
export const MIGRATE_KEY   = 'flashcards_migrated_v2';

export const SAVED_SESSION_KEY = 'flashcards_session_v1';

// ── localStorage helpers ──────────────────────────────────────────────────────

export const OLD_VERB_FRONTS = new Set([
  'send','choose','write','take','give','find','think',
  'buy','sell','hold','rise','fall','make','become','begin',
]);
export function migrateVerbCards(cards) {
  return cards.map(card => {
    if (!OLD_VERB_FRONTS.has(card.front.toLowerCase())) return card;
    const match = card.back.match(/^(.+?) — (.+)$/);
    if (!match) return card;
    return { ...card, front: `${card.front} — ${match[1]}`, back: match[2] };
  });
}
export function loadCards() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    let cards = JSON.parse(raw);
    if (!localStorage.getItem(MIGRATE_KEY)) {
      cards = migrateVerbCards(cards);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cards));
      localStorage.setItem(MIGRATE_KEY, '1');
    }
    // Migrate: add deck field to cards that don't have it
    cards = cards.map(c => c.deck ? c : { ...c, deck: 'yleinen' });
    // Migrate: cumulative counters added alongside the review log
    cards = cards.map(c => ({
      ...c,
      lapses:      c.lapses      ?? 0,
      reviewCount: c.reviewCount ?? 0,
      lastReview:  c.lastReview  ?? null,
    }));
    return cards;
  } catch { return null; }
}
export function saveCards(cards) { localStorage.setItem(STORAGE_KEY, JSON.stringify(cards)); }
export function loadDirection()  { return localStorage.getItem(DIRECTION_KEY) || 'auto'; }
export function saveDirection(d) { localStorage.setItem(DIRECTION_KEY, d); }
export const AUTOSPEAK_KEY = 'flashcards_autospeak';
export function loadAutoSpeak()  { return localStorage.getItem(AUTOSPEAK_KEY) !== '0'; }
export function saveAutoSpeak(v) { localStorage.setItem(AUTOSPEAK_KEY, v ? '1' : '0'); }

// Saved session helpers (open-ended session persistence)
export function loadSavedSession() {
  try { return JSON.parse(localStorage.getItem(SAVED_SESSION_KEY)); }
  catch { return null; }
}
export function saveSavedSession(data) { localStorage.setItem(SAVED_SESSION_KEY, JSON.stringify(data)); }
export function clearSavedSession()    { localStorage.removeItem(SAVED_SESSION_KEY); }
