import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dateStr, dayKey, getStreak, loadHistory, longestStreak, recordStudy } from './progress.js';

beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-04T01:30:00')); });
afterEach(() => vi.useRealTimers());

const day = n => ({ reviewed: n, correct: n, newCards: 0 });

describe('dayKey', () => {
  it('uses the local date, not UTC', () => {
    // 01:30 local on 4 Dec is still 3 Dec in UTC for any zone east of UTC
    expect(dayKey()).toBe('2026-12-04');
    expect(dateStr(-1)).toBe('2026-12-03');
  });
});

describe('getStreak', () => {
  it('counts consecutive days ending today', () => {
    expect(getStreak({ [dateStr(0)]: day(5), [dateStr(-1)]: day(3), [dateStr(-2)]: day(1) })).toBe(3);
  });

  it('a streak ending yesterday is still alive today', () => {
    expect(getStreak({ [dateStr(-1)]: day(3), [dateStr(-2)]: day(1) })).toBe(2);
  });

  it('a missed day breaks it', () => {
    expect(getStreak({ [dateStr(0)]: day(5), [dateStr(-2)]: day(1) })).toBe(1);
    expect(getStreak({})).toBe(0);
  });
});

describe('longestStreak', () => {
  it('finds the longest run anywhere in the history', () => {
    const h = { '2026-11-01': day(1), '2026-11-02': day(1), '2026-11-03': day(1), '2026-11-10': day(1), '2026-11-11': day(1) };
    expect(longestStreak(h)).toBe(3);
  });
});

describe('recordStudy', () => {
  it('adds to today and an undo takes it back', () => {
    recordStudy(true, true);
    recordStudy(false, false);
    expect(loadHistory()[dateStr(0)]).toEqual({ reviewed: 2, correct: 1, newCards: 1 });
    recordStudy(false, false, -1);
    expect(loadHistory()[dateStr(0)]).toEqual({ reviewed: 1, correct: 1, newCards: 1 });
  });
});
