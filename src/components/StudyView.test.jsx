import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StudyView } from './StudyView.jsx';
import { DEFAULT_DECKS } from '../lib/decks.js';
import { dateStr } from '../lib/progress.js';
import { newCard } from '../lib/srs.js';
import { dbLogReview } from '../lib/sync.js';

vi.mock('../lib/sync.js', async orig => ({
  ...(await orig()),
  dbLogReview: vi.fn(), dbSaveCard: vi.fn(), dbDeleteReviewLog: vi.fn(),
}));

const D = 86400000;
let latest;   // the cards as the parent holds them

function Harness({ initial, direction = 'en-fi', mode = 'smart', saved = null }) {
  const [cards, setCards] = useState(initial);
  latest = cards;
  return <StudyView cards={cards} setCards={setCards} direction={direction} setDirection={() => {}}
                    onDone={() => {}} onCram={() => {}} studyDeck={null} studyMode={mode}
                    decks={DEFAULT_DECKS} savedSession={saved} />;
}

const due = (front, o = {}) => ({ ...newCard(front, front + '-fi', null, 'rahoitus'),
  interval: 6, repetitions: 2, reviewCount: 2, lastReview: Date.now() - 7 * D, nextReview: Date.now() - D, ...o });
const fresh = front => newCard(front, front + '-fi', null, 'kurssikirja');

const key = k => act(() => { fireEvent.keyDown(window, { key: k }); });
const reveal = () => key('Enter');
const logged = () => dbLogReview.mock.calls.map(([e]) => e);
function rateAll(rating = 'ArrowRight', max = 60) {
  for (let i = 0; i < max && screen.queryByText('Lopeta sessio', { exact: false }); i++) { reveal(); key(rating); }
}

beforeEach(() => { localStorage.clear(); dbLogReview.mockClear(); vi.useFakeTimers({ shouldAdvanceTime: true }); });
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('StudyView queue', () => {
  it('holds only due reviews and new cards — a card not yet due never comes up', () => {
    const cards = [due('d1'), due('d2'), due('d3'), due('later', { nextReview: Date.now() + 10 * D }),
                   ...Array.from({ length: 8 }, (_, i) => fresh('n' + i))];
    render(<Harness initial={cards} />);
    expect(screen.getByText('✓ 0 / 8')).toBeTruthy();             // 3 due + first 5 new
    rateAll();
    const ids = logged().map(e => latest.find(c => c.id === e.cardId).front);
    expect(ids).not.toContain('later');
    expect(ids).toHaveLength(11);                                  // the rest of the new cards arrive as it goes
    expect(logged().filter(e => e.state === 'new')).toHaveLength(8);
  });

  it('stops introducing new cards at the daily limit', () => {
    localStorage.setItem('flashcards_history', JSON.stringify({ [dateStr(0)]: { reviewed: 10, correct: 10, newCards: 10 } }));
    render(<Harness initial={Array.from({ length: 20 }, (_, i) => fresh('n' + i))} />);
    rateAll();
    expect(logged()).toHaveLength(5);                              // 15 a day, 10 already today
  });
});

describe('StudyView resume', () => {
  it('a saved session drops cards reviewed since it was saved, but keeps a miss being relearned', () => {
    const missed  = due('missed', { interval: 1, nextReview: Date.now() + D });   // missed before the save
    const since   = due('since',  { interval: 6, nextReview: Date.now() + 6 * D }); // rated after the save
    const waiting = due('waiting');
    const saved = { queueIds: [missed.id, since.id, waiting.id], doneIds: [], seenIds: [missed.id],
                    ratedIds: [missed.id], day: dateStr(0), studyDeck: null, studyMode: 'smart' };
    render(<Harness initial={[missed, since, waiting]} saved={saved} />);
    expect(screen.getByText('✓ 0 / 2')).toBeTruthy();
    rateAll();
    expect(logged().map(e => [latest.find(c => c.id === e.cardId).front, e.state]))
      .toEqual([['missed', 'relearn'], ['waiting', 'review']]);
  });
});

describe('StudyView rating', () => {
  it('a card missed and then answered in the same session keeps the shortened interval', () => {
    render(<Harness initial={[due('equity', { interval: 20, repetitions: 4, nextReview: Date.now() - 1000 })]} />);
    reveal(); key('ArrowLeft');                                    // Vaikea: back into the queue
    const afterMiss = latest[0];
    expect(afterMiss.interval).toBe(4);                            // 20 × 0.2
    reveal(); key('ArrowRight');                                   // Oikein the second time
    expect(logged().map(e => e.state)).toEqual(['review', 'relearn']);
    expect(latest[0]).toEqual(afterMiss);                          // schedule untouched by the relearn
  });

  it('in a typing mode ← asks for the retype instead of rating', () => {
    render(<Harness initial={[due('bond', { stage: 2 })]} direction="fi-en" />);
    const input = screen.getByPlaceholderText(/Kirjoita/);
    fireEvent.change(input, { target: { value: 'wrong' } });
    fireEvent.submit(input.closest('form'));
    key('ArrowLeft');
    expect(logged()).toHaveLength(0);
    expect(screen.getByText(/Kirjoita englanniksi/)).toBeTruthy();
  });

  it('arrow keys do nothing once the session is finished', () => {
    render(<Harness initial={[due('equity')]} />);
    reveal(); key('ArrowRight');
    expect(screen.getByText(/Sessio valmis/)).toBeTruthy();
    expect(() => { reveal(); key('ArrowLeft'); }).not.toThrow();
    expect(logged()).toHaveLength(1);
  });
});

describe('grammar cards', () => {
  const gram = (front, back, o = {}) => due('x', { front, back, example: '3. persoona → -s', deck: 'kielioppi-kongruenssi', ...o });

  it('a choice card is answered by picking, shows the explanation, and is scheduled without a stage change', () => {
    const c = gram('She ___ to work. [go | goes]', 'goes', { repetitions: 5 });
    render(<Harness initial={[c]} />);
    expect(screen.getByText('🧩 Kielioppi')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /goes/ }));
    expect(screen.getByText('✓ Oikein!')).toBeTruthy();
    expect(screen.getByText(/3\. persoona/)).toBeTruthy();
    key('ArrowRight');
    expect(logged()).toHaveLength(1);
    expect(logged()[0].direction).toBe('grammar');
    const after = latest[0];
    expect(after.stage || 1).toBe(1);               // 6 reps would promote a word, not a grammar card
    expect(after.nextReview).toBeGreaterThan(Date.now());
  });

  it('typed blanks are graded exactly; a wrong form shows the right one', () => {
    const c = gram('go — past simple ___, past participle ___', 'went | gone', { example: null });
    render(<Harness initial={[c]} />);
    fireEvent.change(screen.getByLabelText('Aukko 1'), { target: { value: 'went' } });
    fireEvent.change(screen.getByLabelText('Aukko 2'), { target: { value: 'goed' } });
    fireEvent.click(screen.getByText('Tarkista'));
    expect(screen.getByText('✗ Väärin')).toBeTruthy();
    expect(screen.getByText('goed')).toBeTruthy();
    expect(screen.getByText('gone')).toBeTruthy();
    key('ArrowLeft');                                // a miss is rated without the word retype step
    expect(logged()[0].rating).toBe(1);
  });
});
