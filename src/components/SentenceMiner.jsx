import { useMemo, useRef, useState } from 'react';
import { makeCloze } from '../lib/answers.js';
import { LANGS, deckLang, loadLastDeck, saveLastDeck } from '../lib/decks.js';
import { cleanSentence, findDuplicate, frontFromSelection, nextSelection, selectionText, tokenize } from '../lib/mining.js';
import { newCard, setPriority } from '../lib/srs.js';
import { saveCards } from '../lib/storage.js';
import { dbSaveCard } from '../lib/sync.js';

const input = 'w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-amber-500';

// Paste a sentence, tap the word or phrase to learn, give its meaning. The
// sentence stays, so several words can be mined from it one after another.
export function SentenceMiner({ cards, setCards, decks, initialSentence = '' }) {
  const [raw,      setRaw]      = useState(initialSentence);
  const [sel,      setSel]      = useState(null);
  const [front,    setFront]    = useState('');
  const [back,     setBack]     = useState('');
  const [deck,     setDeck]     = useState(loadLastDeck);
  const [starred,  setStarred]  = useState(false);
  const [added,    setAdded]    = useState([]);   // { front, sel } mined from this sentence
  const backRef = useRef(null);

  const sentence = cleanSentence(raw);
  const tokens   = useMemo(() => tokenize(sentence), [sentence]);
  const lang     = deckLang(decks, deck);
  const cloze    = front.trim() ? makeCloze(sentence, front.trim()) : null;
  const dup      = findDuplicate(cards, front.split(' — ')[0], deck);
  const firstWord = tokens.findIndex(t => t.word);
  const inSentence = sel ? frontFromSelection(selectionText(sentence, tokens, sel), sel[0] === firstWord) : '';
  const minedIdx = new Set(added.flatMap(a => a.sel ? range(a.sel) : []));

  function changeSentence(text) {
    setRaw(text); setSel(null); setFront(''); setAdded([]);
  }

  function tap(i) {
    const next = nextSelection(sel, i);
    setSel(next);
    setFront(next ? frontFromSelection(selectionText(sentence, tokens, next), next[0] === firstWord) : '');
    if (next) setTimeout(() => backRef.current?.focus({ preventScroll: true }), 0);
  }

  function submit(e) {
    e.preventDefault();
    if (!sentence || !front.trim() || !back.trim()) return;
    let card = newCard(front.trim(), back.trim(), sentence, deck);
    if (starred) card = setPriority(card, true);
    const updated = [...cards, card];
    setCards(updated); saveCards(updated);
    dbSaveCard(card);
    setAdded(a => [...a, { front: card.front, sel }]);
    setSel(null); setFront(''); setBack('');
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label className="block text-gray-400 text-sm mb-1">Lause <span className="text-gray-600">— luetusta tai kuullusta, {LANGS[lang].ess}</span></label>
        <textarea value={raw} onChange={e => changeSentence(e.target.value)} rows={2}
          className={`${input} resize-none`}
          placeholder={lang === 'es' ? 'Liitä lause, esim. El banco subió los tipos de interés.' : 'Liitä lause, esim. The company raised fresh capital to fund its expansion.'} />
      </div>

      {sentence && (
        <div>
          <div className="text-gray-400 text-sm mb-2">
            {sel ? 'Napauta toista sanaa laajentaaksesi fraasiksi' : 'Napauta sanaa tai fraasin ensimmäistä sanaa'}
          </div>
          <div className="bg-gray-800/60 rounded-xl px-4 py-3 text-lg leading-loose" data-testid="mine-sentence">
            {tokens.map((t, i) => !t.word
              ? <span key={i} className={sel && i > sel[0] && i < sel[1] ? 'bg-amber-500 text-gray-900' : 'text-gray-400'}>{t.text}</span>
              : <button type="button" key={i} onClick={() => tap(i)}
                  className={`transition-colors ${
                    sel && i >= sel[0] && i <= sel[1]
                      ? `bg-amber-500 text-gray-900 ${i === sel[0] ? 'rounded-l pl-0.5' : ''} ${i === sel[1] ? 'rounded-r pr-0.5' : ''}`
                    : minedIdx.has(i) ? 'text-green-400 underline decoration-green-600'
                    : 'rounded px-0.5 text-white hover:bg-gray-700'}`}>
                  {t.text}
                </button>)}
          </div>
        </div>
      )}

      {sentence && (
        <>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-gray-400 text-sm mb-1">Sana tai fraasi <span className="text-gray-600">— voit muokata, esim. perusmuotoon</span></label>
              <input value={front} onChange={e => setFront(e.target.value)} className={input} placeholder="Napauta lauseesta" />
            </div>
            <div>
              <label className="block text-gray-400 text-sm mb-1">Merkitys suomeksi</label>
              <input ref={backRef} value={back} onChange={e => setBack(e.target.value)} className={input} placeholder="Mitä se tarkoittaa tässä lauseessa" />
            </div>
          </div>

          {front.trim() && (
            <div className="text-sm rounded-xl bg-gray-800/60 px-4 py-3 space-y-1">
              {cloze
                ? <div><span className="text-gray-500">Aukkotehtävä myöhemmin: </span><span className="text-gray-200">{cloze.sentence}</span></div>
                : <div className="text-amber-300/80">
                    Tästä muodosta ei synny aukkotehtävää: lauseessa on eri muoto.{' '}
                    {inSentence && inSentence.toLowerCase() !== front.trim().toLowerCase()
                      ? <button type="button" onClick={() => setFront(`${front.trim()} — ${inSentence}`)}
                          className="underline text-amber-300 hover:text-amber-200">
                          Lisää lauseen muoto: {front.trim()} — {inSentence}
                        </button>
                      : <>Lisää lauseen muoto perään, esim. <span className="text-gray-300">rise — rose / risen</span>.</>}
                  </div>}
              {dup && <div className="text-amber-300/80">Pakassa on jo kortti „{dup.front}" — {dup.back}</div>}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-3">
            <select value={deck} onChange={e => { setDeck(e.target.value); saveLastDeck(e.target.value); }}
              className="bg-gray-800 border border-gray-700 rounded-xl px-3 py-3 text-white focus:outline-none focus:border-amber-500">
              {decks.filter(d => !d.archived).map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <label className="flex items-center gap-2 text-sm text-gray-300 select-none">
              <input type="checkbox" checked={starred} onChange={e => setStarred(e.target.checked)} className="accent-amber-500" />
              ⭐ Opettele ensin
            </label>
            <button type="submit" disabled={!front.trim() || !back.trim()}
              className="ml-auto px-6 py-3 bg-amber-500 hover:bg-amber-400 disabled:opacity-40 disabled:hover:bg-amber-500 text-gray-900 font-bold rounded-xl transition-colors">
              Lisää kortti
            </button>
          </div>

          {added.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="text-green-400">✓ Lisätty:</span>
              {added.map((a, i) => <span key={i} className="bg-gray-800 text-gray-200 rounded-lg px-2 py-1">{a.front}</span>)}
              <button type="button" onClick={() => changeSentence('')}
                className="ml-auto text-gray-400 hover:text-amber-400">Uusi lause →</button>
            </div>
          )}
        </>
      )}
    </form>
  );
}

function range([a, b]) { return Array.from({ length: b - a + 1 }, (_, k) => a + k); }
