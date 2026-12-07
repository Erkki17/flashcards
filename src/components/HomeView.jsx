import React from 'react';
import { DirectionToggle } from './DirectionToggle.jsx';
import { StatCard } from './StatCard.jsx';
import { STREAK_MILESTONES, getStreak, getXpProgress, loadHistory, loadXP } from '../lib/progress.js';
import { dailyPlan, isDueReview, isNew } from '../lib/srs.js';
import { isGrammarCard } from '../lib/grammar.js';

// ── Home ──────────────────────────────────────────────────────────────────────

export function HomeView({ cards, setView, direction, setDirection, decks, onStudyDeck, onCramDeck, onSmartStudy, savedSession, onResume, onDismissSession }) {
  const history = loadHistory();
  const plan    = dailyPlan(cards, history);
  const streak  = getStreak(history);
  const total  = cards.length;
  // Stages are for words; grammar cards don't move through them
  const words  = cards.filter(c => !isGrammarCard(c));
  const stage1 = words.filter(c => (c.stage || 1) === 1).length;
  const stage2 = words.filter(c => c.stage === 2).length;
  const stage3 = words.filter(c => (c.stage || 1) >= 3).length;
  const [showDecks, setShowDecks] = React.useState(false);
  return (
    <div className="max-w-3xl mx-auto px-4 py-10">
      <div className="flex items-start justify-between mb-2">
        <div>
          <h1 className="text-3xl font-bold text-amber-400">Flashcards</h1>
          <p className="text-gray-400 mt-1">Välilyönnin toisto oppimiseen</p>
        </div>
        <div className="mt-1">
          <DirectionToggle direction={direction} setDirection={setDirection} />
          <p className="text-gray-600 text-xs mt-1.5 text-right">opiskelusuunta</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-4 mt-8 mb-4">
        <StatCard label="Kerrattavana nyt" value={plan.dueReviews} accent />
        <StatCard label="Kortteja yhteensä" value={total} />
      </div>
      <div className="grid grid-cols-3 gap-4 mb-8">
        <StatCard label="🔍 Tunnistus (V1)" value={stage1} hint="vieras kieli → suomi" />
        <StatCard label="✍️ Tuotto (V2)"    value={stage2} hint="suomi → vieras kieli, kirjoittaen" />
        <StatCard label="📝 Käyttö (V3)"    value={stage3} hint="lauseyhteys · aukkotehtävä" />
      </div>
      {/* Today's goal: everything due plus today's new cards */}
      {(() => {
        const doneToday = plan.today.reviewed;
        const pct = plan.done ? 100 : Math.round(doneToday / Math.max(1, doneToday + plan.remaining) * 100);
        return (
          <div className="mb-4 bg-gray-800 rounded-xl p-4">
            {STREAK_MILESTONES.includes(streak) && (
              <div className="text-amber-400 text-sm font-medium mb-2">🔥 {streak} päivän putki! Loistava!</div>
            )}
            <div className="flex justify-between gap-3 text-xs text-gray-400 mb-1">
              <span>{plan.done
                ? `✅ Päivän tavoite tehty · ${doneToday} kertausta`
                : `Tänään: ${doneToday} tehty · jäljellä ${plan.dueReviews} kerrattavaa + ${plan.newLeft} uutta`}</span>
              <span className="whitespace-nowrap">🔥 {streak} pv</span>
            </div>
            <div className="w-full bg-gray-700 rounded-full h-2.5">
              <div className={`h-2.5 rounded-full transition-all ${plan.done ? 'bg-green-500' : 'bg-amber-500'}`}
                style={{width:`${pct}%`}} />
            </div>
          </div>
        );
      })()}

      {/* XP / Level bar */}
      {(() => {
        const xp = loadXP();
        const prog = getXpProgress(xp);
        const pct = Math.round(prog.xpInLevel/prog.xpNeeded*100);
        return (
          <div className="mb-4 bg-gray-800 rounded-xl p-4">
            <div className="flex justify-between text-xs text-gray-400 mb-1">
              <span>⭐ Taso {prog.level} — {prog.name}</span>
              <span>{prog.xpInLevel}/{prog.xpNeeded} XP</span>
            </div>
            <div className="w-full bg-gray-700 rounded-full h-2.5">
              <div className="h-2.5 rounded-full bg-purple-500 transition-all" style={{width:`${pct}%`}} />
            </div>
            {prog.nextName && <div className="text-gray-600 text-xs mt-1">Seuraava: {prog.nextName}</div>}
          </div>
        );
      })()}

      {/* Resume banner */}
      {savedSession && savedSession.queueIds && savedSession.queueIds.length > 0 && (
        <div className="mb-5 bg-indigo-900/25 border border-indigo-500/30 rounded-xl p-4">
          <p className="text-indigo-200 font-medium text-sm mb-3">
            📌 Sinulla on <span className="text-white font-bold">{savedSession.queueIds.length}</span> korttia kesken — jatka siitä mihin jäit?
          </p>
          <div className="flex gap-2">
            <button onClick={onResume}
              className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-lg transition-colors text-sm">
              Jatka
            </button>
            <button onClick={onDismissSession}
              className="flex-1 py-2 bg-gray-700 hover:bg-gray-600 text-gray-300 font-medium rounded-lg transition-colors text-sm">
              Aloita alusta
            </button>
          </div>
        </div>
      )}

      {/* Study mode buttons */}
      <div className="grid grid-cols-2 gap-3 mb-4">
        <button onClick={() => setShowDecks(s => !s)}
          className={`flex items-center justify-center gap-2 px-4 py-3.5 border font-semibold rounded-xl transition-colors ${showDecks ? 'bg-gray-700 border-gray-500 text-white' : 'bg-gray-800 border-gray-600 hover:bg-gray-700 text-gray-200'}`}>
          📦 Valitse pakka
        </button>
        <button onClick={onSmartStudy}
          className="flex items-center justify-center gap-2 px-4 py-3.5 bg-amber-500 hover:bg-amber-400 text-gray-900 font-bold rounded-xl transition-colors">
          🔀 Älykäs kertaus
        </button>
      </div>

      {/* Collapsible deck list */}
      {showDecks && (
        <div className="space-y-2 mb-4">
          {/* All cards option */}
          <button onClick={() => onStudyDeck(null)}
            className="w-full flex items-center justify-between px-4 py-3 bg-gray-700 hover:bg-gray-600 border border-gray-600 text-white font-medium rounded-xl transition-colors">
            <span>📖 Kaikki kortit</span>
            <span className="text-sm opacity-60">{plan.remaining} tänään →</span>
          </button>
          {/* Per-deck rows */}
          {decks.map(deck => {
            const deckCards = cards.filter(c => c.deck === deck.id);
            // Due reviews plus the new cards today's allowance would let in
            const dueCount  = deckCards.filter(isDueReview).length
                            + Math.min(plan.newLeft, deckCards.filter(isNew).length);
            const mastered  = deckCards.filter(c => c.repetitions >= 3).length;
            if (deckCards.length === 0) return null;
            return (
              <div key={deck.id} className="flex items-stretch gap-2">
                <button onClick={() => onStudyDeck(deck.id)}
                  className="flex-1 min-w-0 flex items-center gap-3 px-4 py-3 bg-gray-800 hover:bg-gray-750 border border-gray-700 rounded-xl transition-colors text-left"
                  style={{borderColor: dueCount > 0 ? deck.color + '66' : undefined}}>
                  <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{backgroundColor: deck.color}} />
                  <div className="flex-1 min-w-0">
                    <div className="text-white font-medium text-sm">{deck.name}</div>
                    <div className="text-gray-500 text-xs">{mastered}/{deckCards.length} hallittu</div>
                  </div>
                  {dueCount > 0 && (
                    <span className="text-xs font-semibold px-2 py-1 rounded-full shrink-0"
                      style={{backgroundColor: deck.color + '33', color: deck.color}}>
                      {dueCount} →
                    </span>
                  )}
                </button>
                <button onClick={() => onCramDeck(deck.id)} title="Kertaa koko pakka erääntymisestä välittämättä — ei muuta kertausaikataulua"
                  className="shrink-0 px-3 bg-gray-800 hover:bg-gray-700 border border-gray-700 text-gray-300 text-xs font-medium rounded-xl transition-colors">
                  🎯 Koko pakka
                </button>
              </div>
            );
          })}
          {cards.length === 0 && (
            <div className="w-full py-4 bg-gray-800 text-gray-400 font-medium rounded-xl text-center">
              Ei kortteja — lisää ensimmäinen kortti!
            </div>
          )}
        </div>
      )}
    </div>
  );
}
