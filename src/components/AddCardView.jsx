import { useState } from 'react';
import { LANGS, deckLang, loadLastDeck, saveLastDeck } from '../lib/decks.js';
import { newCard } from '../lib/srs.js';
import { saveCards } from '../lib/storage.js';
import { dbSaveCard } from '../lib/sync.js';

// ── Add / Edit ────────────────────────────────────────────────────────────────

export function AddCardView({ cards, setCards, editCard, setEditCard, decks }) {
  const [front,   setFront]   = useState(editCard ? editCard.front   : '');
  const [back,    setBack]    = useState(editCard ? editCard.back    : '');
  const [example, setExample] = useState(editCard?.example || '');
  const [deck,    setDeck]    = useState(editCard?.deck || loadLastDeck());
  const [saved,   setSaved]   = useState(false);

  function handleSubmit(e) {
    e.preventDefault();
    if (!front.trim() || !back.trim()) return;
    let updated, cardToSync;
    if (editCard) {
      const edited = { ...editCard, front: front.trim(), back: back.trim(), example: example.trim() || null, deck };
      updated = cards.map(c => c.id === editCard.id ? edited : c);
      cardToSync = edited;
      setEditCard(null);
    } else {
      const card = newCard(front.trim(), back.trim(), example.trim() || null, deck);
      updated = [...cards, card];
      cardToSync = card;
    }
    setCards(updated); saveCards(updated);
    dbSaveCard(cardToSync);
    setFront(''); setBack(''); setExample('');
    setSaved(true); setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <h2 className="text-xl font-bold text-amber-400 mb-6">
        {editCard ? 'Muokkaa korttia' : 'Lisää kortti'}
      </h2>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-gray-400 text-sm mb-1">Etupuoli <span className="text-gray-600">— {LANGS[deckLang(decks, deck)].name}</span></label>
          <input value={front} onChange={e => setFront(e.target.value)}
            className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-amber-500"
            placeholder="Sana tai kysymys" />
        </div>
        <div>
          <label className="block text-gray-400 text-sm mb-1">Takapuoli <span className="text-gray-600">— suomi</span></label>
          <textarea value={back} onChange={e => setBack(e.target.value)} rows={3}
            className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-amber-500 resize-none"
            placeholder="Vastaus tai käännös" />
        </div>
        <div>
          <label className="block text-gray-400 text-sm mb-1">Esimerkkilause <span className="text-gray-600">(valinnainen)</span></label>
          <input value={example} onChange={e => setExample(e.target.value)}
            className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-amber-500"
            placeholder={deckLang(decks, deck) === 'es' ? 'Esim. El banco subió los tipos de interés.' : 'Esim. She sold her portfolio before the crash.'} />
        </div>
        <div>
          <label className="block text-gray-400 text-sm mb-1">Pakka</label>
          <select value={deck} onChange={e=>{setDeck(e.target.value);saveLastDeck(e.target.value);}}
            className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-amber-500">
            {decks.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
        <div className="flex gap-3">
          <button type="submit"
            className="flex-1 py-3 bg-amber-500 hover:bg-amber-400 text-gray-900 font-bold rounded-xl transition-colors">
            {editCard ? 'Tallenna muutokset' : 'Lisää kortti'}
          </button>
          {editCard && (
            <button type="button" onClick={() => setEditCard(null)}
              className="px-6 py-3 bg-gray-700 hover:bg-gray-600 text-white rounded-xl transition-colors">
              Peruuta
            </button>
          )}
        </div>
        {saved && <div className="text-green-400 text-sm text-center">Kortti tallennettu!</div>}
      </form>
    </div>
  );
}
