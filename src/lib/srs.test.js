import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NEW_PER_DAY, dailyPlan, getCardDirection, isDueReview, isNew, newCard, priorityFirst, setPriority, sm2, smartSort } from './srs.js';
import { dateStr } from './progress.js';

const D = 86400000;
const NOW = new Date('2026-12-04T10:00:00').getTime();
beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); });
afterEach(() => vi.useRealTimers());

const card = (o = {}) => ({ ...newCard('equity', 'oma pääoma'), ...o });
const reviewed = (o = {}) => card({ interval: 6, repetitions: 2, reviewCount: 2, lastReview: NOW - 6 * D, nextReview: NOW - 1000, ...o });

describe('sm2', () => {
  it('grows the interval 1 → 6 → ×EF on correct answers', () => {
    let c = sm2(card(), 4);
    expect(c.interval).toBe(1);
    c = sm2(c, 4);
    expect(c.interval).toBe(6);
    const ef = c.easeFactor;
    c = sm2(c, 4);
    expect(c.interval).toBe(Math.round(6 * ef));
    expect(c.reviewCount).toBe(3);
    expect(c.nextReview).toBe(NOW + c.interval * D);
    expect(c.lastReview).toBe(NOW);
  });

  it('keeps 20 % of the interval on a lapse and steps back one repetition', () => {
    const c = sm2(reviewed({ interval: 50, repetitions: 5 }), 1);
    expect(c.interval).toBe(10);
    expect(c.repetitions).toBe(4);
    expect(c.lapses).toBe(1);
    expect(c.easeFactor).toBeCloseTo(2.3);
  });

  it('never goes below one day, past 365 days, or outside the EF bounds', () => {
    expect(sm2(reviewed({ interval: 2 }), 1).interval).toBe(1);
    expect(sm2(reviewed({ interval: 300, repetitions: 9, easeFactor: 2.7 }), 4).interval).toBe(365);
    expect(sm2(reviewed({ easeFactor: 1.3 }), 1).easeFactor).toBe(1.3);
    expect(sm2(reviewed({ easeFactor: 2.7 }), 4).easeFactor).toBe(2.7);
  });
});

describe('new and due', () => {
  it('a never-reviewed card is new, not a due review', () => {
    expect(isNew(card())).toBe(true);
    expect(isDueReview(card())).toBe(false);
  });

  it('a missed new card is no longer new', () => {
    expect(isNew(sm2(card(), 1))).toBe(false);
  });

  it('a reviewed card is due only once nextReview has passed', () => {
    expect(isDueReview(reviewed())).toBe(true);
    expect(isDueReview(reviewed({ nextReview: NOW + D }))).toBe(false);
  });
});

describe('dailyPlan', () => {
  const cards = [reviewed(), reviewed(), reviewed({ nextReview: NOW + 5 * D }),
                 ...Array.from({ length: 20 }, () => card())];

  it('asks for every due review plus up to NEW_PER_DAY new cards', () => {
    const p = dailyPlan(cards, {});
    expect(p.dueReviews).toBe(2);
    expect(p.newLeft).toBe(NEW_PER_DAY);
    expect(p.remaining).toBe(2 + NEW_PER_DAY);
    expect(p.done).toBe(false);
  });

  it('counts the new cards already introduced today', () => {
    const p = dailyPlan(cards, { [dateStr(0)]: { reviewed: 12, correct: 10, newCards: 10 } });
    expect(p.newLeft).toBe(NEW_PER_DAY - 10);
  });

  it('is done when nothing is left and something was reviewed', () => {
    const notDue = [reviewed({ nextReview: NOW + D })];
    expect(dailyPlan(notDue, {}).done).toBe(false);
    expect(dailyPlan(notDue, { [dateStr(0)]: { reviewed: 3, correct: 3, newCards: 0 } }).done).toBe(true);
  });
});

describe('ordering', () => {
  it('starred new cards come first', () => {
    const a = card({ front: 'a' }), b = setPriority(card({ front: 'b' }), true);
    expect(priorityFirst([a, b]).map(c => c.front)).toEqual(['b', 'a']);
  });

  it('smartSort: long overdue first, then hardest, then new', () => {
    const overdue = reviewed({ front: 'overdue', nextReview: NOW - 10 * D });
    const hard = reviewed({ front: 'hard', easeFactor: 1.4 });
    const easy = reviewed({ front: 'easy', easeFactor: 2.6 });
    const fresh = card({ front: 'new' });
    expect(smartSort([fresh, easy, hard, overdue]).map(c => c.front)).toEqual(['overdue', 'hard', 'easy', 'new']);
  });
});

describe('getCardDirection', () => {
  it('follows the stage in auto mode', () => {
    expect(getCardDirection(card({ stage: 1 }), 'auto')).toBe('en-fi');
    expect(getCardDirection(card({ stage: 2, reviewCount: 0 }), 'auto')).toBe('fi-en');
    expect(getCardDirection(card({ stage: 2, reviewCount: 3 }), 'auto')).toBe('listen');
    expect(getCardDirection(card({ stage: 3, reviewCount: 0, example: 'We raised equity last year.' }), 'auto')).toBe('cloze');
  });

  it('a fixed direction wins', () => {
    expect(getCardDirection(card({ stage: 3 }), 'fi-en')).toBe('fi-en');
  });
});
