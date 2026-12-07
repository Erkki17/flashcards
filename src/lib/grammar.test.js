import { describe, expect, it } from 'vitest';
import { GRAMMAR_TOPICS, filledSentence, gradeGrammar, isGrammarCard, parseGrammar, topicCards } from './grammar.js';

const card = (front, back, example = null) => ({ front, back, example });

describe('parseGrammar', () => {
  it('reads blanks, choices, answers and the explanation', () => {
    const c = card('She ___ to work every day. [go | goes]', 'goes', '3. persoona → -s');
    expect(parseGrammar(c)).toEqual({
      parts: ['She ', ' to work every day.'], options: ['go', 'goes'], answers: [['goes']], explain: '3. persoona → -s',
    });
  });

  it('two blanks and alternatives', () => {
    const c = card('go — past simple ___, past participle ___', 'went | gone');
    expect(parseGrammar(c).answers).toEqual([['went'], ['gone']]);
    expect(parseGrammar(card('They ___ arrived.', "haven't/have not")).answers).toEqual([["haven't", 'have not']]);
  });
});

describe('gradeGrammar', () => {
  it('is exact apart from case, spacing and apostrophes', () => {
    const c = card('They ___ arrived yet. [haven\'t | hasn\'t]', "haven't");
    expect(gradeGrammar(c, ['Haven’t ']).correct).toBe(true);
    expect(gradeGrammar(c, ["hasn't"]).correct).toBe(false);
    expect(gradeGrammar(card('interested ___ it', 'in'), ['on']).correct).toBe(false);
  });

  it('every blank must be right', () => {
    const c = card('go — ___, ___', 'went | gone');
    expect(gradeGrammar(c, ['went', 'gone'])).toEqual({ correct: true, perBlank: [true, true] });
    expect(gradeGrammar(c, ['went', 'went'])).toEqual({ correct: false, perBlank: [true, false] });
  });
});

it('filledSentence puts the answers in place', () => {
  expect(filledSentence(card('She ___ to work. [go | goes]', 'goes'))).toBe('She goes to work.');
});

describe('topicCards', () => {
  it('every exercise becomes a grammar card in the topic deck, with a fixed id', () => {
    for (const t of GRAMMAR_TOPICS) {
      const cs = topicCards(t);
      expect(cs.length).toBeGreaterThan(5);
      expect(cs.every(c => isGrammarCard(c) && c.deck === t.deck && c.repetitions === 0)).toBe(true);
      expect(new Set(cs.map(c => c.id)).size).toBe(cs.length);
      expect(topicCards(t).map(c => c.id)).toEqual(cs.map(c => c.id));
      // each card's own answer grades as correct
      for (const c of cs) expect(gradeGrammar(c, parseGrammar(c).answers.map(a => a[0])).correct).toBe(true);
    }
  });

  it('a word card is not a grammar card', () => {
    expect(isGrammarCard(card('equity', 'oma pääoma'))).toBe(false);
  });
});
