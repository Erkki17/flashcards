import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SentenceMiner } from './SentenceMiner.jsx';
import { DEFAULT_DECKS } from '../lib/decks.js';
import { isPriority } from '../lib/srs.js';
import { dbSaveCard } from '../lib/sync.js';

vi.mock('../lib/sync.js', async orig => ({ ...(await orig()), dbSaveCard: vi.fn() }));

let latest;
function Harness({ initial = [], sentence }) {
  const [cards, setCards] = useState(initial);
  latest = cards;
  return <SentenceMiner cards={cards} setCards={setCards} decks={DEFAULT_DECKS} initialSentence={sentence} />;
}
const word = w => screen.getByRole('button', { name: w });
const meaning = () => screen.getByPlaceholderText(/Mitä se tarkoittaa/);
const frontInput = () => screen.getByPlaceholderText('Napauta lauseesta');
const add = () => fireEvent.click(screen.getByRole('button', { name: 'Lisää kortti' }));

beforeEach(() => { localStorage.clear(); dbSaveCard.mockClear(); });
afterEach(cleanup);

const S = 'The company raised fresh capital to fund its expansion.';

describe('SentenceMiner', () => {
  it('makes a card from a tapped phrase, with the sentence as its example, and keeps the sentence', () => {
    render(<Harness sentence={S} />);
    fireEvent.click(word('raised'));
    fireEvent.click(word('capital'));
    expect(frontInput().value).toBe('raised fresh capital');
    fireEvent.change(meaning(), { target: { value: 'kerätä pääomaa' } });
    add();
    expect(latest).toHaveLength(1);
    expect(latest[0]).toMatchObject({ front: 'raised fresh capital', back: 'kerätä pääomaa', example: S, repetitions: 0 });
    expect(dbSaveCard).toHaveBeenCalledWith(latest[0]);
    // Ready for the next word from the same sentence
    expect(frontInput().value).toBe('');
    expect(word('expansion')).toBeTruthy();
    expect(screen.getByText('✓ Lisätty:')).toBeTruthy();
  });

  it('a base form that misses the sentence gets the sentence form added on request', () => {
    render(<Harness sentence={S} />);
    fireEvent.click(word('raised'));
    fireEvent.click(word('capital'));
    fireEvent.change(frontInput(), { target: { value: 'raise capital' } });
    expect(screen.getByText(/ei synny aukkotehtävää/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Lisää lauseen muoto/ }));
    expect(frontInput().value).toBe('raise capital — raised fresh capital');
    expect(screen.getByText(/Aukkotehtävä myöhemmin/)).toBeTruthy();
  });

  it('warns about a card already in the deck and can star the new one', () => {
    const existing = { id: 'x', front: 'expansion', back: 'laajentuminen', deck: 'yleinen' };
    render(<Harness initial={[existing]} sentence={S} />);
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'yleinen' } });
    fireEvent.click(word('expansion'));
    expect(screen.getByText(/Pakassa on jo kortti/)).toBeTruthy();
    fireEvent.click(screen.getByLabelText(/Opettele ensin/));
    fireEvent.change(meaning(), { target: { value: 'kasvu' } });
    add();
    expect(isPriority(latest[1])).toBe(true);
  });

  it('needs a meaning before adding', () => {
    render(<Harness sentence={S} />);
    fireEvent.click(word('expansion'));
    expect(screen.getByRole('button', { name: 'Lisää kortti' }).disabled).toBe(true);
  });
});
