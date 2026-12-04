import { useState } from 'react';
import { loadLastDeck, saveLastDeck } from '../lib/decks.js';
import { isPriority, newCard, setPriority } from '../lib/srs.js';
import { saveCards } from '../lib/storage.js';
import { dbDeleteCard, dbSaveCard } from '../lib/sync.js';

// ── Import ────────────────────────────────────────────────────────────────────

export function ImportView({ cards, setCards, decks }) {
  const [text,  setText]  = useState('');
  const [deck,  setDeck]  = useState(loadLastDeck());
  const [moveExisting, setMoveExisting] = useState(false);
  const [msg,   setMsg]   = useState('');
  const [error, setError] = useState('');

  // Pasted items are matched to existing cards on front and back together, so an
  // English card that merely shares a front (e.g. "come") is never touched.
  const pairKey = (f, b) => `${String(f).trim().toLowerCase()}\n${String(b).trim().toLowerCase()}`;

  // Deletes every card that matches a pasted item — the way to clear out a batch
  // that was imported once, without clicking through the card list.
  function handleDelete() {
    setMsg(''); setError('');
    try {
      const parsed = JSON.parse(text.trim());
      if (!Array.isArray(parsed)) throw new Error('Pitää olla JSON-taulukko');
      const keys = new Set(parsed
        .filter(item => item.front && item.back)
        .map(item => pairKey(item.front, item.back)));
      const doomed = cards.filter(c => keys.has(pairKey(c.front, c.back)));
      if (doomed.length === 0) { setMsg('Listan kortteja ei löytynyt sovelluksesta.'); return; }
      if (!confirm(`Poistetaanko ${doomed.length} korttia pysyvästi? Niiden edistyminen poistuu, eikä poistoa voi perua.`)) return;
      const ids = new Set(doomed.map(c => c.id));
      const updated = cards.filter(c => !ids.has(c.id));
      setCards(updated); saveCards(updated);
      doomed.forEach(c => dbDeleteCard(c.id));
      setText('');
      setMsg(`Poistettiin ${doomed.length} korttia`);
    } catch (e) { setError('Virheellinen JSON: ' + e.message); }
  }

  function handleImport() {
    setMsg(''); setError('');
    try {
      const parsed = JSON.parse(text.trim());
      if (!Array.isArray(parsed)) throw new Error('Pitää olla JSON-taulukko');
      // An item's own "deck" wins; without one it goes to the deck picked above.
      const resolveDeck = item => item.deck
        ? (decks.find(d=>d.id===item.deck)||decks.find(d=>d.name.includes(item.deck))||{id:deck}).id
        : deck;
      // Re-pasting a list with "move" on relocates cards that already exist with the
      // same front and back, keeping their progress.
      const moveTo = new Map();
      if (moveExisting) parsed.forEach(item => {
        if (item.front && item.back) moveTo.set(pairKey(item.front, item.back), resolveDeck(item));
      });
      // "priority": true on an item that already exists stars that card too, so a
      // list can be re-pasted just to mark its words. Only unreviewed cards can be
      // starred — the star orders new cards, see isPriority.
      const starKeys = new Set(parsed
        .filter(item => item.priority === true && item.front && item.back)
        .map(item => pairKey(item.front, item.back)));
      const changed = [];
      let movedCount = 0, starredCount = 0;
      const kept = cards.map(c => {
        const k = pairKey(c.front, c.back);
        let m = c;
        const target = moveTo.get(k);
        if (target && target !== (c.deck || 'yleinen')) { m = { ...m, deck: target }; movedCount++; }
        if (starKeys.has(k) && c.repetitions === 0 && !isPriority(c)) { m = setPriority(m, true); starredCount++; }
        if (m !== c) changed.push(m);
        return m;
      });
      const existing = new Set(cards.map(c => c.front.toLowerCase()));
      const toAdd = parsed
        .filter(item => item.front && item.back && !existing.has(String(item.front).trim().toLowerCase()))
        .map(item => {
          const c = newCard(String(item.front).trim(), String(item.back).trim(), item.example||null, resolveDeck(item));
          return item.priority === true ? setPriority(c, true) : c;
        });
      if (toAdd.length === 0 && changed.length === 0) { setMsg('Ei uusia kortteja tuotavaksi (kaikki jo olemassa).'); return; }
      const updated = [...kept, ...toAdd];
      setCards(updated); saveCards(updated);
      [...changed, ...toAdd].forEach(c => dbSaveCard(c));
      setText('');
      const summary = [
        toAdd.length > 0 && `tuotiin ${toAdd.length} uutta korttia`,
        movedCount > 0 && `siirrettiin ${movedCount} korttia toiseen pakkaan`,
        starredCount > 0 && `merkittiin ${starredCount} olemassa olevaa korttia tärkeäksi`,
      ].filter(Boolean).join(', ');
      setMsg(summary[0].toUpperCase() + summary.slice(1));
    } catch (e) { setError('Virheellinen JSON: ' + e.message); }
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <h2 className="text-xl font-bold text-amber-400 mb-2">Tuo kortit</h2>
      <p className="text-gray-400 text-sm mb-6">
        Liitä JSON-taulukko muodossa:{' '}
        <code className="text-amber-300">[{"{"}"front":"...", "back":"..."{"}"}]</code>
        <br />
        Lisää korttiin <code className="text-amber-300">"priority": true</code>, niin se opetellaan ennen muita uusia kortteja. Toimii myös jo tuotuihin, vielä kertaamattomiin kortteihin.
      </p>
      <textarea value={text} onChange={e => setText(e.target.value)} rows={10}
        className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-amber-500 resize-none font-mono text-sm mb-4"
        placeholder={'[\n  {"front": "hello", "back": "hei"},\n  {"front": "world", "back": "maailma"}\n]'} />
      <div className="mb-4">
        <label className="block text-gray-400 text-sm mb-1">Pakka</label>
        <select value={deck} onChange={e=>{setDeck(e.target.value);saveLastDeck(e.target.value);}}
          className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-amber-500">
          {decks.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <p className="text-gray-500 text-xs mt-1">Kortit, joissa ei ole "deck"-kenttää, menevät tähän pakkaan.</p>
      </div>
      <label className="flex items-start gap-2 text-gray-400 text-sm mb-4 cursor-pointer">
        <input type="checkbox" checked={moveExisting} onChange={e => setMoveExisting(e.target.checked)}
          className="mt-0.5 accent-amber-500" />
        <span>Siirrä myös jo olemassa olevat samat kortit (sama etu- ja takapuoli) tähän pakkaan. Edistyminen säilyy.</span>
      </label>
      <button onClick={handleImport} disabled={!text.trim()}
        className="w-full py-3 bg-amber-500 hover:bg-amber-400 disabled:bg-gray-700 disabled:text-gray-500 text-gray-900 font-bold rounded-xl transition-colors">
        Tuo kortit
      </button>
      <button onClick={handleDelete} disabled={!text.trim()}
        className="w-full mt-3 py-2.5 border border-red-500/40 text-red-300 hover:bg-red-500/10 disabled:border-gray-700 disabled:text-gray-600 disabled:hover:bg-transparent text-sm font-medium rounded-xl transition-colors">
        Poista listan kortit sovelluksesta
      </button>
      {msg   &&<div className="mt-4 text-green-400 text-center font-medium">{msg}</div>}
      {error && <div className="mt-4 text-red-400 text-center text-sm">{error}</div>}
    </div>
  );
}
