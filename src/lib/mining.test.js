import { describe, expect, it } from 'vitest';
import { cleanSentence, findDuplicate, frontFromSelection, nextSelection, selectionText, sharedTextFromUrl, tokenize } from './mining.js';

const S = "The firm's CEO raised €2.5 billion in new capital.";

describe('tokenize', () => {
  it('splits words from the rest and rebuilds the sentence exactly', () => {
    const t = tokenize(S);
    expect(t.filter(x => x.word).map(x => x.text)).toEqual(["The", "firm's", 'CEO', 'raised', '2.5', 'billion', 'in', 'new', 'capital']);
    expect(t.map(x => x.text).join('')).toBe(S);
  });

  it('keeps hyphenated words and accented letters whole', () => {
    expect(tokenize('A well-known año').filter(x => x.word).map(x => x.text)).toEqual(['A', 'well-known', 'año']);
  });
});

describe('selecting words', () => {
  const t = tokenize(S);
  const idx = w => t.findIndex(x => x.text === w);

  it('a tap picks a word, a second tap stretches to a phrase', () => {
    let sel = nextSelection(null, idx('raised'));
    expect(selectionText(S, t, sel)).toBe('raised');
    sel = nextSelection(sel, idx('capital'));
    expect(selectionText(S, t, sel)).toBe('raised €2.5 billion in new capital');
    sel = nextSelection(sel, idx('new'));                    // inside: start over
    expect(selectionText(S, t, sel)).toBe('new');
    expect(nextSelection(sel, idx('new'))).toBeNull();       // the only word again: clear
  });

  it('stretches backwards too', () => {
    const sel = nextSelection(nextSelection(null, idx('capital')), idx('new'));
    expect(selectionText(S, t, sel)).toBe('new capital');
  });
});

describe('frontFromSelection', () => {
  it('lower-cases ordinary words but keeps names, acronyms and I', () => {
    expect(frontFromSelection('The firm', true)).toBe('the firm');
    expect(frontFromSelection('raised', false)).toBe('raised');
    expect(frontFromSelection('CEO', false)).toBe('CEO');
    expect(frontFromSelection('Raise capital', true)).toBe('raise capital');
    expect(frontFromSelection('London Stock Exchange', false)).toBe('London Stock Exchange');
  });
});

describe('cleanSentence', () => {
  it('drops quotes and collapses white space', () => {
    expect(cleanSentence('  “Rates   rose\nsharply.”  ')).toBe('Rates rose sharply.');
  });
});

describe('findDuplicate', () => {
  const cards = [{ front: 'rise — rose / risen', deck: 'rahoitus' }, { front: 'Equity', deck: 'rahoitus' }];
  it('matches the headword in the same deck, ignoring case', () => {
    expect(findDuplicate(cards, 'equity', 'rahoitus')).toBe(cards[1]);
    expect(findDuplicate(cards, 'rise', 'rahoitus')).toBe(cards[0]);
    expect(findDuplicate(cards, 'equity', 'yleinen')).toBeNull();
  });
});

describe('sharedTextFromUrl', () => {
  it('takes the shared text without the page URL', () => {
    const u = 'https://x.test/flashcards/?text=' + encodeURIComponent('"Margins narrowed." https://news.test/a');
    expect(sharedTextFromUrl(u)).toBe('Margins narrowed.');
  });
  it('null when nothing was shared', () => {
    expect(sharedTextFromUrl('https://x.test/flashcards/')).toBeNull();
  });
});
