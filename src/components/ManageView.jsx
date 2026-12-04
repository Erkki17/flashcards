import { useState } from 'react';
import { getDeckColor } from '../lib/decks.js';
import { isLeech, isPriority, setPriority } from '../lib/srs.js';
import { saveCards } from '../lib/storage.js';
import { dbDeleteCard, dbSaveCard } from '../lib/sync.js';

// ── Manage ────────────────────────────────────────────────────────────────────

export function ManageView({ cards, setCards, setEditCard, setView, decks }) {
  const [search, setSearch] = useState('');
  const [leechOnly, setLeechOnly] = useState(false);
  const leechCount = cards.filter(isLeech).length;
  const filtered = cards.filter(
    c => (c.front.toLowerCase().includes(search.toLowerCase()) ||
          c.back.toLowerCase().includes(search.toLowerCase())) &&
         (!leechOnly || isLeech(c))
  );

  function deleteCard(id) {
    if (!confirm('Poistetaanko kortti?')) return;
    const updated = cards.filter(c => c.id !== id);
    setCards(updated); saveCards(updated);
    dbDeleteCard(id);
  }

  function togglePriority(card) {
    const toggled = setPriority(card, !isPriority(card));
    const updated = cards.map(c => c.id === card.id ? toggled : c);
    setCards(updated); saveCards(updated);
    dbSaveCard(toggled);
  }

  function statusLabel(card) {
    const stage = card.stage || 1;
    if (stage >= 3) return { label: '📝 V3', cls: 'text-emerald-400' };
    if (stage === 2) return { label: '✍️ V2', cls: 'text-purple-400' };
    if (card.repetitions === 0) return { label: '🔍 V1 · Uusi',      cls: 'text-blue-400' };
    if (card.repetitions >= 3)  return { label: '🔍 V1 · Valmis',    cls: 'text-amber-400' };
    return                             { label: '🔍 V1 · Oppiminen', cls: 'text-green-400' };
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <h2 className="text-xl font-bold text-amber-400 mb-4">Kortit ({cards.length})</h2>
      <input value={search} onChange={e => setSearch(e.target.value)}
        className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-2.5 text-white focus:outline-none focus:border-amber-500 mb-4"
        placeholder="Hae kortteja…" />
      {leechCount > 0 && (
        <button onClick={() => setLeechOnly(v => !v)}
          className={`mb-4 text-sm rounded-xl px-3 py-2 border transition-colors ${
            leechOnly
              ? 'bg-red-500/20 border-red-500/50 text-red-300'
              : 'bg-gray-800 border-gray-700 text-gray-400 hover:border-red-500/40 hover:text-red-300'
          }`}>
          🩹 Ongelmakortit ({leechCount}){leechOnly ? ' · näytä kaikki' : ''}
        </button>
      )}
      <div className="space-y-2">
        {filtered.map(card => {
          const { label, cls } = statusLabel(card);
          return (
            <div key={card.id} className="bg-gray-800 rounded-xl px-4 py-3 flex items-center gap-3 border border-gray-700">
              <div className="flex-1 min-w-0">
                <p className="text-white font-medium truncate">{card.front}</p>
                <p className="text-gray-400 text-sm truncate">{card.back}</p>
                {card.example && <p className="text-gray-600 text-xs truncate italic">{card.example}</p>}
              </div>
              <div className="w-2 h-2 rounded-full shrink-0" style={{backgroundColor: getDeckColor(decks, card.deck)}} />
              <span className={`text-xs font-medium ${cls} shrink-0`}>{label}</span>
              {isLeech(card) && (
                <span className="text-xs font-medium text-red-300 bg-red-500/15 rounded px-1.5 py-0.5 shrink-0"
                  title={`Väärin ${card.lapses} kertaa — harkitse kortin uudelleenkirjoitusta`}>
                  🩹 {card.lapses}×
                </span>
              )}
              {card.repetitions === 0 && (
                <button onClick={() => togglePriority(card)}
                  className={`text-lg leading-none p-1 shrink-0 transition-colors ${
                    isPriority(card) ? 'text-amber-400' : 'text-gray-600 hover:text-amber-400'
                  }`}
                  title={isPriority(card) ? 'Tärkeä — opetellaan ennen muita uusia. Poista tähti' : 'Merkitse tärkeäksi: opetellaan ennen muita uusia'}>
                  {isPriority(card) ? '★' : '☆'}
                </button>
              )}
              <select value={card.deck||'yleinen'}
                onChange={e=>{
                  const updated=cards.map(c=>c.id===card.id?{...c,deck:e.target.value}:c);
                  setCards(updated);saveCards(updated);dbSaveCard({...card,deck:e.target.value});
                }}
                className="text-xs bg-gray-700 border border-gray-600 rounded px-1.5 py-1 text-gray-400 focus:outline-none shrink-0 max-w-[100px]"
                title="Siirrä pakkaan">
                {decks.map(d=><option key={d.id} value={d.id}>{d.name.split(' ').slice(1).join(' ')||d.name}</option>)}
              </select>
              <button onClick={() => { setEditCard(card); setView('add'); }}
                className="text-gray-400 hover:text-amber-400 transition-colors p-1 shrink-0" title="Muokkaa">✏️</button>
              <button onClick={() => deleteCard(card.id)}
                className="text-gray-400 hover:text-red-400 transition-colors p-1 shrink-0" title="Poista">🗑️</button>
            </div>
          );
        })}
        {filtered.length === 0 && (
          <p className="text-gray-500 text-center py-8">
            {leechOnly ? 'Ei ongelmakortteja hakuehdolla.' : 'Ei kortteja.'}
          </p>
        )}
      </div>
    </div>
  );
}
