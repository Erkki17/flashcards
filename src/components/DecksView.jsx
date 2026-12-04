import { useState } from 'react';
import { LANGS, loadDeckTombs, saveDeckTombs } from '../lib/decks.js';
import { isDueReview } from '../lib/srs.js';
import { saveCards } from '../lib/storage.js';
import { dbDeleteCard } from '../lib/sync.js';

// ── Decks ─────────────────────────────────────────────────────────────────────

export function DecksView({ cards, setCards, decks, setDecks }) {
  const [newName, setNewName] = useState('');
  const [newLang, setNewLang] = useState('en');
  const [editId,  setEditId]  = useState(null);
  const [editName,setEditName]= useState('');

  function createDeck() {
    const name = newName.trim();
    if (!name) return;
    const id = name.toLowerCase().replace(/[^a-z0-9]/g,'_') + '_' + Date.now();
    const colors = ['#F59E0B','#3B82F6','#10B981','#8B5CF6','#EF4444','#EC4899','#14B8A6'];
    const color = colors[decks.length % colors.length];
    // A non-English deck starts outside the smart mix, like Spanish does.
    const updated = [...decks, { id, name, color, lang: newLang, smart: newLang === 'en', updatedAt: Date.now() }];
    setDecks(updated);
    setNewName(''); setNewLang('en');
  }

  function patchDeck(id, patch) {
    const updated = decks.map(d => d.id === id ? { ...d, ...patch, updatedAt: Date.now(), adopted: false } : d);
    setDecks(updated);
  }

  function renameDeck(id) {
    const name = editName.trim();
    if (!name) return;
    const updated = decks.map(d => d.id===id ? {...d, name, updatedAt: Date.now(), adopted: false} : d);
    setDecks(updated);
    setEditId(null); setEditName('');
  }

  function deleteDeck(id) {
    const deck = decks.find(d=>d.id===id);
    if (!deck) return;
    const cardCount = cards.filter(c=>c.deck===id).length;
    const msg = cardCount > 0
      ? `Haluatko varmasti poistaa pakan "${deck.name}" ja kaikki sen ${cardCount} korttia? Niiden edistyminen poistuu pysyvästi. Jos haluat vain pois kertauksista, arkistoi pakka.`
      : `Haluatko varmasti poistaa pakan "${deck.name}"?`;
    if (!confirm(msg)) return;
    // The cards go too. Left behind, they would lose their deck and drift into
    // smart review, which ignores decks it doesn't know.
    const doomed = cards.filter(c => c.deck === id);
    if (doomed.length > 0) {
      const remaining = cards.filter(c => c.deck !== id);
      setCards(remaining); saveCards(remaining);
      doomed.forEach(c => dbDeleteCard(c.id));
    }
    // A tombstone, so the deck isn't restored from another device's list
    saveDeckTombs({ ...loadDeckTombs(), [id]: Date.now() });
    const updated = decks.filter(d=>d.id!==id);
    setDecks(updated);
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <h2 className="text-xl font-bold text-amber-400 mb-6">Sanapakat</h2>
      <div className="space-y-3 mb-6">
        {decks.map(deck => {
          const deckCards = cards.filter(c=>c.deck===deck.id);
          const mastered  = deckCards.filter(c=>c.repetitions>=3).length;
          const due       = deckCards.filter(isDueReview).length;
          const isDefault = deck.id==='yleinen';
          return (
            <div key={deck.id} className={`bg-gray-800 rounded-xl p-4 border border-gray-700 ${deck.archived ? 'opacity-60' : ''}`}>
              {editId===deck.id ? (
                <div className="flex gap-2">
                  <input value={editName} onChange={e=>setEditName(e.target.value)}
                    className="flex-1 bg-gray-700 border border-gray-600 rounded-lg px-3 py-1.5 text-white text-sm focus:outline-none focus:border-amber-500"
                    onKeyDown={e=>{if(e.key==='Enter')renameDeck(deck.id);if(e.key==='Escape')setEditId(null);}}
                    autoFocus />
                  <button onClick={()=>renameDeck(deck.id)} className="px-3 py-1.5 bg-amber-500 text-gray-900 font-medium rounded-lg text-sm">Tallenna</button>
                  <button onClick={()=>setEditId(null)} className="px-3 py-1.5 bg-gray-700 text-gray-400 rounded-lg text-sm">Peruuta</button>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  <div className="w-3 h-3 rounded-full shrink-0" style={{backgroundColor:deck.color}} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-white font-medium">{deck.name}</span>
                      {deck.archived
                        ? <span className="text-xs bg-gray-700 text-gray-400 px-1.5 py-0.5 rounded-full">📦 Arkistoitu</span>
                        : due>0 && <span className="text-xs bg-amber-500/20 text-amber-400 px-1.5 py-0.5 rounded-full">{due} erääntynyt</span>}
                    </div>
                    <div className="text-gray-500 text-xs mt-0.5">{deckCards.length} korttia · {mastered} hallittu</div>
                    <div className="flex flex-wrap items-center gap-2 mt-2">
                      <select value={deck.lang || 'en'} onChange={e => patchDeck(deck.id, { lang: e.target.value })}
                        className="text-xs bg-gray-700 border border-gray-600 rounded px-1.5 py-1 text-gray-300 focus:outline-none"
                        title="Kieli: ääntäminen, tekstit ja aksenttinäppäimet">
                        {Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v.code} · {v.name}</option>)}
                      </select>
                      {!deck.archived && <button onClick={() => patchDeck(deck.id, { smart: deck.smart === false })}
                        className={`text-xs rounded px-2 py-1 border transition-colors ${
                          deck.smart === false
                            ? 'bg-gray-800 border-gray-600 text-gray-500 hover:text-gray-300'
                            : 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                        }`}
                        title="Otetaanko pakka mukaan älykkääseen kertaukseen">
                        {deck.smart === false ? 'Ei älykkäässä kertauksessa' : '🔀 Älykkäässä kertauksessa'}
                      </button>}
                      {!isDefault && (
                        <button onClick={() => patchDeck(deck.id, { archived: !deck.archived })}
                          className="text-xs rounded px-2 py-1 border bg-gray-800 border-gray-600 text-gray-400 hover:text-gray-200 transition-colors"
                          title={deck.archived ? 'Palauta pakka kertauksiin' : 'Pois kaikista kertauksista — kortit ja edistyminen säilyvät'}>
                          {deck.archived ? '↩ Palauta kertauksiin' : '📦 Arkistoi'}
                        </button>
                      )}
                    </div>
                  </div>
                  <button onClick={()=>{setEditId(deck.id);setEditName(deck.name);}}
                    className="text-gray-500 hover:text-amber-400 transition-colors p-1" title="Nimeä uudelleen">✏️</button>
                  {!isDefault && (
                    <button onClick={()=>deleteDeck(deck.id)}
                      className="text-gray-500 hover:text-red-400 transition-colors p-1" title="Poista">🗑️</button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div className="bg-gray-800 rounded-xl p-4 border border-gray-700">
        <p className="text-gray-400 text-sm font-medium mb-3">Luo uusi pakka</p>
        <div className="flex gap-2">
          <input value={newName} onChange={e=>setNewName(e.target.value)}
            className="flex-1 bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-amber-500"
            placeholder="Pakan nimi, esim. 🏢 Työsanasto"
            onKeyDown={e=>e.key==='Enter'&&createDeck()} />
          <select value={newLang} onChange={e => setNewLang(e.target.value)}
            className="bg-gray-700 border border-gray-600 rounded-lg px-2 py-2 text-white text-sm focus:outline-none focus:border-amber-500">
            {Object.entries(LANGS).map(([k, v]) => <option key={k} value={k}>{v.code}</option>)}
          </select>
          <button onClick={createDeck} disabled={!newName.trim()}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-400 disabled:bg-gray-600 text-gray-900 font-medium rounded-lg text-sm transition-colors">
            Luo
          </button>
        </div>
      </div>
    </div>
  );
}
