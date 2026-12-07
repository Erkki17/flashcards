import { useEffect, useRef, useState } from 'react';
import { GRAMMAR_DRILLS } from '../data/grammar.js';
import { GRAMMAR_TOPICS, topicCards, topicDeck } from '../lib/grammar.js';
import { isDueReview, isNew, shuffle } from '../lib/srs.js';
import { saveCards } from '../lib/storage.js';
import { dbSaveCard } from '../lib/sync.js';

// ── Grammar ───────────────────────────────────────────────────────────────────

export function DrillSession({ drillType, onRestart }) {
  const [exercises]               = useState(() => shuffle(GRAMMAR_DRILLS[drillType]));
  const [idx,    setIdx]          = useState(0);
  const [phase,  setPhase]        = useState('question');
  const [score,  setScore]        = useState({ correct: 0, total: 0 });
  const [done,   setDone]         = useState(false);
  const [ps,     setPs]           = useState('');
  const [pp,     setPp]           = useState('');
  const [inp,    setInp]          = useState('');
  const [result, setResult]       = useState(null);
  const nextRef  = useRef(null);
  const firstRef = useRef(null);

  const ex = exercises[idx];

  useEffect(() => {
    if (phase === 'question') firstRef.current?.focus();
    else nextRef.current?.focus();
  }, [idx, phase]);

  function advance() {
    if (idx + 1 >= exercises.length) { setDone(true); return; }
    setIdx(i => i + 1); setPhase('question');
    setPs(''); setPp(''); setInp(''); setResult(null);
  }
  function submit(correct, extra = {}) {
    setResult({ correct, ...extra });
    setScore(s => ({ correct: s.correct + (correct ? 1 : 0), total: s.total + 1 }));
    setPhase('answered');
  }
  const checkVerb = e => { e.preventDefault();
    const psOk = ps.trim().toLowerCase() === ex.pastSimple.toLowerCase();
    const ppOk = pp.trim().toLowerCase() === ex.pastParticiple.toLowerCase();
    submit(psOk && ppOk, { psOk, ppOk }); };
  const checkPrep = e => { e.preventDefault();
    submit(inp.trim().toLowerCase() === ex.answer.toLowerCase()); };
  const pickAgreement = opt =>
    submit(opt.toLowerCase() === ex.answer.toLowerCase(), { selected: opt });

  function SentenceBlank({ fill, fillClass }) {
    const parts = ex.sentence.split('___');
    return (
      <p className="text-xl text-white leading-relaxed text-center">
        {parts[0]}
        {fill
          ? <span className={`font-bold mx-1 ${fillClass}`}>{fill}</span>
          : <span className="inline-block border-b-2 border-amber-500 w-14 mx-1 align-bottom" />}
        {parts[1]}
      </p>
    );
  }

  if (done) {
    const pct = Math.round(score.correct / exercises.length * 100);
    return (
      <div className="text-center py-10">
        <div className="text-5xl mb-4">{pct === 100 ? '🎉' : pct >= 70 ? '👍' : '📝'}</div>
        <h3 className="text-2xl font-bold text-amber-400 mb-1">{score.correct} / {exercises.length} oikein</h3>
        <p className="text-gray-400 mb-8">{pct}% oikein</p>
        <button onClick={onRestart} className="px-8 py-3 bg-amber-500 hover:bg-amber-400 text-gray-900 font-bold rounded-xl transition-colors">
          Aloita uudelleen
        </button>
      </div>
    );
  }

  const Question = () => {
    if (drillType === 'verbs') return (
      <form onSubmit={checkVerb} className="space-y-4">
        <div className="bg-gray-800 rounded-2xl p-8 border border-gray-700 text-center">
          <p className="text-gray-500 text-xs uppercase tracking-wider mb-2">Infinitive</p>
          <p className="text-4xl font-bold text-white">{ex.infinitive}</p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {[
            { label: 'Past Simple',     val: ps, set: setPs, ref: firstRef, ph: 'e.g. went' },
            { label: 'Past Participle', val: pp, set: setPp, ref: null,     ph: 'e.g. gone' },
          ].map(({ label, val, set, ref, ph }) => (
            <div key={label}>
              <label className="text-gray-400 text-xs mb-1.5 block">{label}</label>
              <input ref={ref} value={val} onChange={e => set(e.target.value)}
                className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-amber-500"
                placeholder={ph} autoComplete="off" spellCheck="false" />
            </div>
          ))}
        </div>
        <button type="submit" disabled={!ps.trim() || !pp.trim()}
          className="w-full py-3 bg-amber-500 hover:bg-amber-400 disabled:bg-gray-700 disabled:text-gray-500 text-gray-900 font-bold rounded-xl transition-colors">
          Tarkista
        </button>
      </form>
    );
    if (drillType === 'prepositions') return (
      <form onSubmit={checkPrep} className="space-y-4">
        <div className="bg-gray-800 rounded-2xl p-8 border border-gray-700">
          <p className="text-gray-500 text-xs uppercase tracking-wider mb-4 text-center">Täydennä prepositio</p>
          <SentenceBlank />
        </div>
        <input ref={firstRef} value={inp} onChange={e => setInp(e.target.value)}
          className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-white text-lg focus:outline-none focus:border-amber-500"
          placeholder="Kirjoita prepositio…" autoComplete="off" spellCheck="false" />
        <button type="submit" disabled={!inp.trim()}
          className="w-full py-3 bg-amber-500 hover:bg-amber-400 disabled:bg-gray-700 disabled:text-gray-500 text-gray-900 font-bold rounded-xl transition-colors">
          Tarkista
        </button>
      </form>
    );
    return (
      <div className="space-y-6">
        <div className="bg-gray-800 rounded-2xl p-8 border border-gray-700">
          <p className="text-gray-500 text-xs uppercase tracking-wider mb-4 text-center">Valitse oikea muoto</p>
          <SentenceBlank />
        </div>
        <div className="grid grid-cols-2 gap-4">
          {ex.options.map((opt, i) => (
            <button key={opt} ref={i === 0 ? firstRef : null} onClick={() => pickAgreement(opt)}
              className="py-5 bg-gray-700 hover:bg-gray-600 text-white text-xl font-semibold rounded-xl transition-colors">
              {opt}
            </button>
          ))}
        </div>
      </div>
    );
  };

  const Answered = () => {
    const ok = result?.correct;
    const banner = (
      <div className={`rounded-xl px-5 py-3 border text-center font-semibold ${ok ? 'bg-green-500/10 border-green-500/30 text-green-300' : 'bg-red-500/10 border-red-500/30 text-red-300'}`}>
        {ok ? '✓ Oikein!' : '✗ Väärin'}
      </div>
    );
    const nextBtn = (
      <button ref={nextRef} onClick={advance}
        className="w-full py-3 bg-gray-700 hover:bg-gray-600 text-white font-semibold rounded-xl transition-colors">
        {idx + 1 < exercises.length ? 'Seuraava →' : 'Näytä tulos'}
      </button>
    );
    if (drillType === 'verbs') return (
      <div className="space-y-3">
        <div className="bg-gray-800 rounded-2xl p-6 border border-gray-700 text-center">
          <p className="text-gray-500 text-xs uppercase tracking-wider mb-1">Infinitive</p>
          <p className="text-3xl font-bold text-white">{ex.infinitive}</p>
        </div>
        {banner}
        <div className="grid grid-cols-2 gap-3">
          {[
            { label: 'Past Simple',     yours: ps, ans: ex.pastSimple,     ok: result.psOk },
            { label: 'Past Participle', yours: pp, ans: ex.pastParticiple, ok: result.ppOk },
          ].map(({ label, yours, ans, ok }) => (
            <div key={label} className={`rounded-xl p-4 border ${ok ? 'border-green-500/30 bg-green-500/5' : 'border-red-500/30 bg-red-500/5'}`}>
              <p className="text-gray-500 text-xs mb-1">{label}</p>
              <p className={`font-semibold ${ok ? 'text-green-400' : 'text-red-400'}`}>{yours || '—'}</p>
              {!ok && <p className="text-white text-sm mt-1">→ <span className="font-bold">{ans}</span></p>}
            </div>
          ))}
        </div>
        {nextBtn}
      </div>
    );
    if (drillType === 'prepositions') return (
      <div className="space-y-3">
        <div className="bg-gray-800 rounded-2xl p-8 border border-gray-700">
          <SentenceBlank fill={inp || '—'} fillClass={ok ? 'text-green-400' : 'text-red-400'} />
          {!ok && <p className="text-gray-400 text-sm mt-3 text-center">Oikea: <span className="text-white font-bold">{ex.answer}</span></p>}
        </div>
        {banner}{nextBtn}
      </div>
    );
    return (
      <div className="space-y-3">
        <div className="bg-gray-800 rounded-2xl p-8 border border-gray-700">
          <SentenceBlank fill={result.selected} fillClass={ok ? 'text-green-400' : 'text-red-400'} />
          {!ok && <p className="text-gray-400 text-sm mt-3 text-center">Oikea: <span className="text-white font-bold">{ex.answer}</span></p>}
        </div>
        {banner}{nextBtn}
      </div>
    );
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <span className="text-gray-400 text-sm">Tehtävä {idx + 1} / {exercises.length}</span>
        <span className="text-amber-400 text-sm font-medium">{score.correct} oikein</span>
      </div>
      <div className="w-full bg-gray-800 rounded-full h-1.5 mb-8">
        <div className="bg-amber-500 h-1.5 rounded-full transition-all" style={{ width: `${(idx / exercises.length) * 100}%` }} />
      </div>
      {phase === 'question' ? <Question /> : <Answered />}
    </div>
  );
}

// A topic taken into review becomes a deck of grammar cards, scheduled with the
// words. Taking it again adds only exercises that are missing, so progress on
// the ones already there is never reset.
function ReviewTopics({ cards, setCards, decks, setDecks, onStudyDeck }) {
  const [added, setAdded] = useState(null);
  function take(topic) {
    const have = new Set(cards.map(c => c.id));
    const fresh = topicCards(topic).filter(c => !have.has(c.id));
    if (!decks.some(d => d.id === topic.deck)) setDecks([...decks, { ...topicDeck(topic), updatedAt: Date.now() }]);
    if (fresh.length) {
      const next = [...cards, ...fresh];
      setCards(next); saveCards(next);
      fresh.forEach(dbSaveCard);
    }
    setAdded({ id: topic.id, n: fresh.length });
  }
  return (
    <div className="mb-10">
      <h3 className="text-sm font-semibold text-gray-300 mb-1">🗓️ Kertauksessa</h3>
      <p className="text-gray-500 text-xs mb-3">
        Kertaukseen otetut tehtävät tulevat päivittäiseen kertaukseen sanojen joukossa ja palaavat sitä harvemmin, mitä paremmin ne osaat.
      </p>
      <div className="space-y-2">
        {GRAMMAR_TOPICS.map(t => {
          const inDeck = cards.filter(c => c.deck === t.deck);
          const total = topicCards(t).length;
          const due = inDeck.filter(isDueReview).length, fresh = inDeck.filter(isNew).length;
          const taken = inDeck.length > 0;
          return (
            <div key={t.id} className="flex items-center gap-3 bg-gray-800 border border-gray-700 rounded-xl px-4 py-3">
              <div className="flex-1 min-w-0">
                <div className="text-white text-sm font-medium truncate">{t.name}</div>
                <div className="text-gray-500 text-xs">
                  {taken
                    ? <>{inDeck.length}/{total} kertauksessa · {due} erääntynyt · {fresh} uutta</>
                    : t.desc}
                  {added?.id === t.id && <span className="text-green-400 ml-2">✓ {added.n ? `${added.n} lisätty` : 'kaikki jo mukana'}</span>}
                </div>
              </div>
              {taken && due + fresh > 0 && (
                <button onClick={() => onStudyDeck(t.deck)}
                  className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-gray-900 text-xs font-bold rounded-lg transition-colors whitespace-nowrap">
                  Kertaa
                </button>
              )}
              {inDeck.length < total && (
                <button onClick={() => take(t)}
                  className="px-3 py-1.5 bg-gray-700 hover:bg-gray-600 text-white text-xs font-medium rounded-lg transition-colors whitespace-nowrap">
                  {taken ? '➕ Lisää puuttuvat' : '➕ Ota kertaukseen'}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function GrammarView({ cards, setCards, decks, setDecks, onStudyDeck }) {
  const [drillType,   setDrillType]   = useState('verbs');
  const [sessionKey,  setSessionKey]  = useState(0);
  const TABS = GRAMMAR_TOPICS.map(t => ({ id: t.id, label: t.name.replace('🧩 ', ''), desc: t.desc }));
  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <h2 className="text-xl font-bold text-amber-400 mb-6">Kielioppi</h2>
      <ReviewTopics cards={cards} setCards={setCards} decks={decks} setDecks={setDecks} onStudyDeck={onStudyDeck} />
      <h3 className="text-sm font-semibold text-gray-300 mb-1">🎯 Harjoittele nyt</h3>
      <p className="text-gray-500 text-xs mb-3">Vapaa harjoitus — ei vaikuta kertausaikatauluun.</p>
      <div className="grid grid-cols-3 gap-2 mb-8">
        {TABS.map(t => (
          <button key={t.id} onClick={() => { setDrillType(t.id); setSessionKey(k => k + 1); }}
            className={`py-3 px-2 rounded-xl text-sm font-medium transition-colors border ${
              drillType === t.id
                ? 'bg-amber-500 text-gray-900 border-amber-500'
                : 'bg-gray-800 text-gray-400 border-gray-700 hover:border-amber-500/40 hover:text-white'
            }`}>
            <div className="font-semibold">{t.label}</div>
            <div className={`text-xs mt-0.5 ${drillType === t.id ? 'text-amber-900' : 'text-gray-600'}`}>{t.desc}</div>
          </button>
        ))}
      </div>
      <DrillSession key={`${drillType}-${sessionKey}`} drillType={drillType} onRestart={() => setSessionKey(k => k + 1)} />
    </div>
  );
}
