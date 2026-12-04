import { beforeEach, describe, expect, it } from 'vitest';
import { DECKS_KEY, adoptOrphanDecks, archivedDeckIds, deckLang, loadDecks, mergeDecks } from './decks.js';

beforeEach(() => localStorage.clear());

describe('mergeDecks', () => {
  it('the newer edit of a deck wins, from either side', () => {
    const remote = [{ id: 'a', name: 'A cloud', updatedAt: 5 }, { id: 'b', name: 'B cloud', updatedAt: 1 }];
    const local  = [{ id: 'a', name: 'A here',  updatedAt: 3 }, { id: 'b', name: 'B here',  updatedAt: 9 }];
    expect(mergeDecks(remote, local, {}).map(d => d.name)).toEqual(['A cloud', 'B here']);
  });

  it('keeps decks only one side has', () => {
    expect(mergeDecks([{ id: 'a' }], [{ id: 'b' }], {}).map(d => d.id)).toEqual(['a', 'b']);
  });

  it('on a tie a real deck beats a placeholder adopted from cards', () => {
    const merged = mergeDecks([{ id: 'x', name: '📁 X', adopted: true, updatedAt: 0 }], [{ id: 'x', name: 'Real', updatedAt: 0 }], {});
    expect(merged[0].name).toBe('Real');
  });

  it('a tombstone removes the deck unless it was edited after the deletion', () => {
    const tombs = { a: 10, b: 10 };
    const merged = mergeDecks([{ id: 'a', updatedAt: 5 }, { id: 'b', updatedAt: 20 }], [], tombs);
    expect(merged.map(d => d.id)).toEqual(['b']);
  });
});

describe('adoptOrphanDecks', () => {
  const decks = [{ id: 'yleinen', name: 'Yleinen' }];

  it('returns the same list when every deck is known', () => {
    expect(adoptOrphanDecks(decks, [{ deck: 'yleinen', front: 'x' }])).toBe(decks);
  });

  it('an English orphan joins smart review, a Spanish one is archived', () => {
    const out = adoptOrphanDecks(decks, [
      { deck: 'oma_pakka_1712345678901', front: 'leverage' },
      { deck: 'sanasto_1712345678902', front: '¿dónde está?' },
      { deck: 'sanasto_1712345678902', front: 'la playa' },
    ]);
    const en = out.find(d => d.id.startsWith('oma')), es = out.find(d => d.id.startsWith('sanasto'));
    expect(en).toMatchObject({ name: '📁 Oma pakka', lang: 'en', smart: true, archived: false, adopted: true });
    expect(es).toMatchObject({ name: '📁 Sanasto', lang: 'es', smart: false, archived: true, adopted: true });
  });
});

describe('loadDecks', () => {
  it('archives Spanish decks once; a deck restored later stays restored', () => {
    const decks = loadDecks();
    expect(decks.find(d => d.id === 'espanja').archived).toBe(true);
    expect(archivedDeckIds(decks).has('espanja')).toBe(true);
    localStorage.setItem(DECKS_KEY, JSON.stringify(decks.map(d => d.id === 'espanja' ? { ...d, archived: false } : d)));
    expect(loadDecks().find(d => d.id === 'espanja').archived).toBe(false);
  });

  it('deckLang falls back to English', () => {
    expect(deckLang([{ id: 'espanja', lang: 'es' }], 'espanja')).toBe('es');
    expect(deckLang([], 'rahoitus')).toBe('en');
  });
});
