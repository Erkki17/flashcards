import { describe, expect, it } from 'vitest';
import { editDistance, gradeAnswer, makeCloze, parseBack } from './answers.js';

describe('gradeAnswer', () => {
  it('exact, ignoring case and surrounding space', () => {
    expect(gradeAnswer('  Equity ', 'equity')).toBe('exact');
  });

  it('the headword alone is enough for a verb card', () => {
    expect(gradeAnswer('rise', 'rise — rose / risen')).toBe('exact');
  });

  it('missing accents are an accent near-miss', () => {
    expect(gradeAnswer('esta', 'está')).toBe('accent');
    expect(gradeAnswer('ano', 'año')).toBe('accent');
  });

  it('one typo is tolerated from five letters up', () => {
    expect(gradeAnswer('equty', 'equity')).toBe('typo');
    expect(gradeAnswer('bnd', 'bond')).toBe(false);
  });

  it('a wrong word is wrong', () => {
    expect(gradeAnswer('liability', 'equity')).toBe(false);
  });
});

describe('editDistance', () => {
  // Callers only ask "at most 1?", so anything further is just "2 or more"
  it('tells 0 and 1 apart from more', () => {
    expect(editDistance('abc', 'abc')).toBe(0);
    expect(editDistance('abc', 'abd')).toBe(1);
    expect(editDistance('abc', 'abcd')).toBe(1);
    expect(editDistance('abc', 'xyz')).toBeGreaterThanOrEqual(2);
    expect(editDistance('abc', 'abcdef')).toBeGreaterThanOrEqual(2);
  });
});

describe('makeCloze', () => {
  it('blanks the matching verb form', () => {
    const c = makeCloze('Prices have risen sharply.', 'rise — rose / risen');
    expect(c.answer).toBe('risen');
    expect(c.sentence).toBe('Prices have _____ sharply.');
  });

  it('allows a short suffix but not a different word', () => {
    expect(makeCloze('She raised two bonds.', 'bond').answer).toBe('bonds');
    expect(makeCloze('It failed because of costs.', 'be')).toBeNull();
  });

  it('null without an example', () => {
    expect(makeCloze(null, 'bond')).toBeNull();
  });
});

describe('parseBack', () => {
  it('splits the hint after a dash', () => {
    expect(parseBack('velka — lainat ja muut')).toEqual({ main: 'velka', hint: 'lainat ja muut' });
    expect(parseBack('velka')).toEqual({ main: 'velka', hint: null });
  });
});
