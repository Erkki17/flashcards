// Scheduling: SM-2 intervals, card stages and directions, what is due or new,
// and the day's plan. Pure functions over card objects.
import { makeCloze } from './answers.js';
import { dateStr } from './progress.js';

// ── Ratings ───────────────────────────────────────────────────────────────────
// Ratings are stored in FSRS convention so no translation is needed at migration:
//   Vaikea → 1 (Again), Uudestaan → 2 (Hard), Oikein → 3 (Good).
// state: 'new' (first ever review), 'review' (a scheduled one), 'relearn' (seen
// again in the same session after a miss), 'cram' (whole-deck review).
export const FSRS_RATING = { 1: 1, 2: 2, 4: 3 };

// ── Retention & leeches ───────────────────────────────────────────────────────
// "Mature" = the card had been held 21+ days when it came up. That is the
// standard cut-off for real retention; counting young cards inflates the number
// because you just saw them. Target band for mature retention is 85-90%:
// below it the intervals are too long, above it you are reviewing more than needed.
export const MATURE_DAYS     = 21;
export const LEECH_THRESHOLD = 8;   // lapses before a card is flagged for a rewrite
export const EF_FLOOR_MARK   = 1.35; // cards at/below this are stuck near the 1.3 floor

export function isLeech(card) { return (card.lapses || 0) >= LEECH_THRESHOLD; }

// The day's goal is what the schedule asks for: every card that is due, plus up
// to this many new ones. A fixed card count (it was 50) could only be met on a
// light day by reviewing cards early, which inflated their intervals.
export const NEW_PER_DAY     = 15;
export const NEW_FIRST_BATCH = 5;   // new cards in a session's opening queue; the rest arrive as it goes

// ── Cards ─────────────────────────────────────────────────────────────────────

export function newCard(front, back, example=null, deck='yleinen') {
  return {
    id: crypto.randomUUID(),
    front, back, example, deck,
    interval: 0, repetitions: 0, easeFactor: 2.5,
    nextReview: Date.now(),
    stage: 1,
    // Cumulative counters. `repetitions` is SM-2 state and resets on a lapse;
    // these never do, and feed leech detection and the future FSRS migration.
    lapses: 0, reviewCount: 0, lastReview: null,
  };
}

// Progressive mode: determine effective direction based on card stage
// Stage thresholds (consecutive-ish successes, since lapses only step back one)
export const STAGE2_AT = 3; // recognition -> production
export const STAGE3_AT = 6; // production  -> use in context (cloze)

// Stage -> mode. Stage 3 is only reachable in auto mode and only when the
// example sentence yields a cloze; otherwise the card keeps practising as stage 2.
// Every 4th review of a stage-2+ card is a listening card instead. Pronunciation
// is a dimension of word knowledge no other card type touches, and interleaving
// it beats adding a fourth sequential stage. Deterministic on reviewCount so the
// same card doesn't flip modes on a re-render mid-session.
export const LISTEN_EVERY = 4;

export function getCardDirection(card, direction) {
  if (direction !== 'auto') return direction;
  const stage = card?.stage || 1;
  if (stage < 2) return 'en-fi';
  if ((card.reviewCount || 0) % LISTEN_EVERY === LISTEN_EVERY - 1) return 'listen';
  if (stage >= 3 && makeCloze(card.example, card.front)) return 'cloze';
  return 'fi-en';
}

// Ease-factor deltas per button. The original SM-2 formula gives q=4 a delta of
// exactly 0.00, so with this app's 1/2/4 buttons the factor could only ever decay
// toward the 1.3 floor — "ease hell". These deltas let a card recover.
export const EF_DELTA = { 1: -0.20, 2: -0.15, 4: +0.05 };
export const EF_MIN = 1.3, EF_MAX = 2.7;
export const MAX_INTERVAL   = 365;  // days — without a cap intervals run to centuries
export const LAPSE_KEEP     = 0.20; // keep 20% of the interval on a lapse, don't reset to 1

export function sm2(card, quality) {
  let { interval, repetitions, easeFactor } = card;
  const q = quality;
  let lapses = card.lapses || 0;
  if (q < 3) {
    lapses += 1;
    // Step back one repetition instead of wiping progress: a single bad day
    // shouldn't demote a nearly-graduated card all the way to the start.
    repetitions = Math.max(0, repetitions - 1);
    interval    = Math.max(1, Math.round(interval * LAPSE_KEEP));
  } else {
    repetitions += 1;
    if      (repetitions === 1) interval = 1;
    else if (repetitions === 2) interval = 6;
    else interval = Math.round(interval * easeFactor);
  }
  interval   = Math.min(interval, MAX_INTERVAL);
  easeFactor = Math.min(EF_MAX, Math.max(EF_MIN, easeFactor + (EF_DELTA[q] ?? 0)));
  return {
    ...card, interval, repetitions, easeFactor, lapses,
    reviewCount: (card.reviewCount || 0) + 1,
    lastReview:  Date.now(),
    nextReview:  Date.now() + interval * 86400000,
  };
}

export function isDue(card)     { return card.nextReview <= Date.now(); }
// Never reviewed. interval stays 0 until the first rating (a miss sets it to 1),
// which also covers cards reviewed before reviewCount existed.
export function isNew(card)     { return !(card.interval > 0) && !(card.reviewCount > 0); }
export function isDueReview(card) { return !isNew(card) && isDue(card); }

// What today still asks for, over the given cards (pass only active decks).
export function dailyPlan(cards, history) {
  const today = history[dateStr(0)] || { reviewed: 0, correct: 0, newCards: 0 };
  const dueReviews = cards.filter(isDueReview).length;
  const newLeft = Math.max(0, Math.min(NEW_PER_DAY - (today.newCards || 0), cards.filter(isNew).length));
  const remaining = dueReviews + newLeft;
  return { today, dueReviews, newLeft, remaining, done: today.reviewed > 0 && remaining === 0 };
}
// A starred new card is introduced before the other new cards. The star lives in
// nextReview (a timestamp far in the past) so it syncs without a schema change;
// the first review reschedules the card through sm2 and the star goes with it.
export const PRIORITY_TS = 1;
export function isPriority(card)       { return card.repetitions === 0 && card.nextReview <= PRIORITY_TS; }
export function setPriority(card, on)  { return { ...card, nextReview: on ? PRIORITY_TS : Date.now() }; }
export function priorityFirst(list)    { return [...list.filter(isPriority), ...list.filter(c => !isPriority(c))]; }

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Smart sort: prioritize overdue 7+ days, then lowest easeFactor, then new cards
export function smartSort(dueCards) {
  const now = Date.now();
  const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000;
  const g1 = [], g2 = [], g3 = [];
  for (const c of dueCards) {
    if (c.repetitions === 0) g3.push(c);
    else if (now - c.nextReview >= SEVEN_DAYS) g1.push(c);
    else g2.push(c);
  }
  g1.sort((a, b) => a.nextReview - b.nextReview);   // most overdue first
  g2.sort((a, b) => a.easeFactor - b.easeFactor);   // hardest first
  return [...g1, ...g2, ...priorityFirst(g3)];
}
