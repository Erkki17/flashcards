import { useEffect, useRef, useState } from 'react';
import { DirectionToggle } from './DirectionToggle.jsx';
import { GrammarExercise } from './GrammarExercise.jsx';
import { SessionSummaryView } from './SessionSummaryView.jsx';
import { gradeAnswer, makeCloze, parseBack } from '../lib/answers.js';
import { LANGS, archivedDeckIds, deckLang } from '../lib/decks.js';
import { LEVELS, STREAK_MILESTONES, XP_BY_Q, checkNewAchievements, computeAchieveValues, dateStr, getLevelIdx, getStreak, loadAchievements, loadHistory, loadXP, recordStudy, saveAchievements, saveXP } from '../lib/progress.js';
import { speak } from '../lib/speech.js';
import { FSRS_RATING, NEW_FIRST_BATCH, NEW_PER_DAY, STAGE2_AT, STAGE3_AT, dailyPlan, getCardDirection, isDueReview, isNew, priorityFirst, shuffle, sm2, smartSort } from '../lib/srs.js';
import { clearSavedSession, loadAutoSpeak, saveAutoSpeak, saveCards, saveSavedSession } from '../lib/storage.js';
import { dbDeleteReviewLog, dbLogReview, dbSaveCard } from '../lib/sync.js';
import { grammarSpeech, isGrammarCard } from '../lib/grammar.js';

// ── Study ─────────────────────────────────────────────────────────────────────

export function RatingButtons({ onRate, cram }) {
  return (
    <div className="grid grid-cols-3 gap-3">
      {[
        { label: 'Vaikea',    sub: 'pian uudelleen',   q: 1, color: 'bg-red-700 hover:bg-red-600',    key: '←' },
        { label: 'Uudestaan', sub: 'hetken kuluttua',  q: 2, color: 'bg-orange-600 hover:bg-orange-500', key: '↓' },
        { label: 'Oikein',    sub: 'huomiselle',       q: 4, color: 'bg-green-600 hover:bg-green-500', key: '→', ...(cram ? { sub: 'pois jonosta' } : {}) },
      ].map(({ label, sub, q, color, key }) => (
        <button key={q} onClick={() => onRate(q)}
          className={`py-2.5 px-2 ${color} text-white font-semibold rounded-xl transition-colors flex flex-col items-center gap-0.5`}>
          <span>{label}</span>
          <span className="text-xs opacity-50 font-normal">{sub}</span>
          <span className="text-xs opacity-30 font-normal">{key}</span>
        </button>
      ))}
    </div>
  );
}

// Tap-to-insert keys for letters a Finnish keyboard makes awkward (ñ, ¿ …).
// Inserts at the caret and hands focus straight back to the input.
export function AccentBar({ chars, inputRef, value, setValue }) {
  if (!chars || chars.length === 0) return null;
  function insert(ch) {
    const el = inputRef.current;
    const start = el?.selectionStart ?? value.length;
    const end   = el?.selectionEnd   ?? value.length;
    setValue(value.slice(0, start) + ch + value.slice(end));
    requestAnimationFrame(() => { if (el) { el.focus(); el.setSelectionRange(start + 1, start + 1); } });
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {chars.map(ch => (
        <button key={ch} type="button" tabIndex={-1}
          onMouseDown={e => e.preventDefault()}
          onClick={() => insert(ch)}
          className="w-9 h-9 rounded-lg bg-gray-800 border border-gray-700 hover:border-amber-500/60 hover:text-amber-300 text-gray-300 transition-colors">
          {ch}
        </button>
      ))}
    </div>
  );
}

export function StudyView({ cards, setCards, direction, setDirection, onDone, onCram, studyDeck, studyMode, decks, savedSession }) {
  // Cram: the whole deck regardless of due dates, for a test. Answers don't touch
  // the schedule — a review hours after the last one would inflate its intervals.
  const isCram = studyMode === 'cram';
  // Which cards this session draws from. Declared before the queue state below,
  // whose initialiser uses it. Smart mode skips decks opted out of the mix.
  const nonSmartDecks = new Set((decks || []).filter(d => d.smart === false).map(d => d.id));
  const archived      = archivedDeckIds(decks);
  function inScope(c) {
    if (studyDeck != null)     return c.deck === studyDeck;
    if (archived.has(c.deck || 'yleinen')) return false;
    if (studyMode === 'smart') return !nonSmartDecks.has(c.deck || 'yleinen');
    return true;
  }

  // ── Queue state ──────────────────────────────────────────────────────────────
  const [liveQueue,    setLiveQueue]    = useState(() => {
    if (savedSession) {
      // Restore from saved session; in-progress (seenIds) cards go first
      const cardMap = new Map(cards.map(c => [c.id, c]));
      const seenSet = new Set(savedSession.seenIds || []);
      // The session is saved only on "Tallenna ja lopeta". A card rated after
      // that (resumed, then closed without saving again) is neither due nor new
      // any more, and asking it again would be an early review that stretches
      // its interval. Misses still being relearned were saved in ratedIds.
      const rated = new Set(savedSession.day === dateStr(0) ? savedSession.ratedIds || [] : []);
      const stillAsked = c => isCram || rated.has(c.id) || isDueReview(c) || isNew(c);
      // inScope drops cards whose deck was archived after the session was saved
      const restored = (savedSession.queueIds || []).map(id => cardMap.get(id)).filter(Boolean)
        .filter(inScope).filter(stillAsked);
      const inProgress = restored.filter(c => seenSet.has(c.id));
      const fresh = restored.filter(c => !seenSet.has(c.id));
      return [...inProgress, ...fresh];
    }
    if (isCram) return shuffle(cards.filter(inScope));
    // Due reviews and a first handful of new cards. Cards that aren't due yet
    // are never pulled in: reviewing them early stretched their intervals.
    const reviews = cards.filter(c => inScope(c) && isDueReview(c));
    const ordered = studyMode === 'smart' ? smartSort(reviews)
                  : [...reviews].sort((a, b) => a.nextReview - b.nextReview);
    return [...ordered, ...newCardsFor(ordered, new Set(), cards, NEW_FIRST_BATCH)];
  });
  const [doneIds,      setDoneIds]      = useState(() =>
    savedSession ? new Set(savedSession.doneIds || []) : new Set()
  );
  const [seenIds,      setSeenIds]      = useState(() =>
    savedSession ? new Set(savedSession.seenIds || []) : new Set()
  );

  // ── UI state ─────────────────────────────────────────────────────────────────
  const [phase,        setPhase]        = useState('question');
  const [typed,        setTyped]        = useState('');
  const [correct,      setCorrect]      = useState(null);
  const [hintShown,    setHintShown]    = useState(false);
  const [graduated,    setGraduated]    = useState(null); // toast text, or null
  const [sessionXP,    setSessionXP]    = useState(0);
  const [sessionCards, setSessionCards] = useState(0);
  const [levelUp,      setLevelUp]      = useState(null);
  const [streakToast,  setStreakToast]  = useState(null);
  const [feedbackMsg,  setFeedbackMsg]  = useState(null);
  const [newCardsMsg,  setNewCardsMsg]  = useState(null);
  const [showQuit,     setShowQuit]     = useState(false);
  const [autoSpeak,    setAutoSpeak]    = useState(loadAutoSpeak);
  const [undoSnapshot,    setUndoSnapshot]    = useState(null);
  const [letterHintLevel, setLetterHintLevel] = useState(0);
  const [retypeValue,     setRetypeValue]     = useState('');
  const [retypeError,     setRetypeError]     = useState(false);
  const [pendingQuality,  setPendingQuality]  = useState(null); // set when Vaikea/Uudestaan chosen, triggers retype
  const [typoPending,     setTypoPending]     = useState(false); // false | 'typo' | 'accent' — near-miss, must be rewritten
  const inputRef    = useRef(null);
  const retypeRef   = useRef(null);
  const rateRef     = useRef(null);
  const undoTimerRef = useRef(null);
  const lastLogIdRef = useRef(null); // review_log row for the rating undo would reverse
  const recentRef    = useRef([]);   // last 10 outcomes, drives how fast new cards arrive
  const replayRef    = useRef(null); // replays the listening prompt, wired below
  const canRateRef  = useRef(true); // false when retype required but not done
  // Cards already rated this session; a later rating of one is relearning
  const ratedRef     = useRef(new Set(
    savedSession && savedSession.day === dateStr(0) ? savedSession.ratedIds || [] : []
  ));

  // ── Derived values ───────────────────────────────────────────────────────────
  const card         = liveQueue[0];
  const isGrammar    = isGrammarCard(card);
  const effectiveDir = !card ? 'en-fi' : isGrammar ? 'grammar' : getCardDirection(card, direction);
  const isFiEn       = effectiveDir === 'fi-en';
  const isCloze      = effectiveDir === 'cloze';
  const isListen     = effectiveDir === 'listen';
  const lang         = card ? deckLang(decks, card.deck) : 'en';
  const L            = LANGS[lang];
  const isTyping     = isFiEn || isCloze || isListen;  // these share the typing UI
  const isAnswerFirst = isTyping || isGrammar;          // no flipping: answer, then rate
  const uniqueInLive = new Set(liveQueue.map(c => c.id)).size;
  const totalUnique  = doneIds.size + uniqueInLive;
  const progressPct  = totalUnique > 0 ? Math.round(doneIds.size / totalUnique * 100) : 0;
  const newLeftCount = isCram ? 0 : newCardsFor(liveQueue, doneIds, cards, Infinity).length;

  // ── Auto-inject helper (fires when queue < 20 total cards) ───────────────────
  // How many new cards to pull in, based on how the last 10 reviews went.
  // Borrowed from Birdbrain's idea of holding the learner at the edge of their
  // ability — without its machine learning. A bad run shouldn't pile on new work.
  function injectCount(queueLen) {
    const r = recentRef.current;
    if (r.length < 5) return 5;                       // too early to judge
    const acc = r.filter(Boolean).length / r.length;
    let n = acc >= 0.85 ? 7
          : acc >= 0.70 ? 5
          : acc >= 0.50 ? 2
          : 0;
    // Never let the queue run dry just because accuracy dipped — that would end
    // the session instead of slowing it down.
    if (queueLen === 0) n = Math.max(n, 2);
    return n;
  }

  // New cards today's allowance still lets in, after those already waiting in
  // `queue` (not rated yet) and those introduced earlier today.
  function newCardsFor(queue, done, allCards, want) {
    const byId = new Map(allCards.map(c => [c.id, c]));
    const waiting = new Set(queue.filter(c => isNew(byId.get(c.id) || c)).map(c => c.id)).size;
    const introduced = loadHistory()[dateStr(0)]?.newCards || 0;
    const allowance = NEW_PER_DAY - introduced - waiting;
    if (allowance <= 0) return [];
    const ids = new Set(queue.map(c => c.id));
    return priorityFirst(allCards.filter(c => inScope(c) && isNew(c) && !done.has(c.id) && !ids.has(c.id)))
      .slice(0, Math.min(want, allowance));
  }

  // Only ever new cards. It used to take any card in scope, so every session
  // drained the whole deck and reviewed not-yet-due cards early.
  function autoInject(queue, done, allCards) {
    if (isCram || queue.length >= 20) return { queue, added: 0 };
    const want = injectCount(queue.length);
    if (want === 0) return { queue, added: 0 };
    const toAdd = newCardsFor(queue, done, allCards, want);
    return { queue: [...queue, ...toAdd], added: toAdd.length };
  }

  // ── Save current session to localStorage ─────────────────────────────────────
  function saveCurrentSession(queue, done, seen) {
    saveSavedSession({
      queueIds:  queue.map(c => c.id),
      doneIds:   [...done],
      seenIds:   [...seen],
      ratedIds:  [...ratedRef.current],
      day:       dateStr(0),
      studyDeck,
      studyMode,
    });
  }

  // ── Effects ──────────────────────────────────────────────────────────────────
  useEffect(() => {
    if (card) setSeenIds(s => { const ns = new Set(s); ns.add(card.id); return ns; });
    setPhase('question'); setTyped(''); setCorrect(null); setHintShown(false);
    setLetterHintLevel(0); setRetypeValue(''); setRetypeError(false); setPendingQuality(null); setTypoPending(false);
  }, [card?.id, direction]);

  useEffect(() => {
    if (isTyping && phase === 'question') inputRef.current?.focus();
  }, [card?.id, phase, isTyping]);

  // Listening card: play the word on arrival, so the prompt reaches the learner
  // without a click. Short delay lets the card mount first.
  useEffect(() => {
    if (!isListen || phase !== 'question' || !card) return;
    const t = setTimeout(() => speak(card.front.split(' — ')[0].trim(), lang), 220);
    return () => clearTimeout(t);
  }, [card?.id, isListen, phase, lang]);

  // Pronounce the target-language word whenever the answer is revealed —
  // by flipping, typing an answer, or the reveal button. replayRef always
  // holds this render's word (the cloze form, or the headword).
  useEffect(() => {
    if (!autoSpeak || phase !== 'answered' || !card) return;
    const t = setTimeout(() => replayRef.current?.(), 150);
    return () => clearTimeout(t);
  }, [card?.id, phase, autoSpeak]);

  useEffect(() => {
    function onKey(e) {
      if (showQuit) return;
      const tag = document.activeElement?.tagName;
      const inInput = tag === 'BUTTON' || tag === 'INPUT' || tag === 'TEXTAREA';
      if (!isAnswerFirst && !inInput) {
        if (e.key === 'ArrowUp') {
          e.preventDefault(); setPhase(p => p === 'question' ? 'answered' : 'question'); return;
        }
        if (e.key === 'Enter') {
          setPhase(p => p === 'question' ? 'answered' : 'question'); return;
        }
      }
      if (isListen && e.ctrlKey && e.code === 'Space') {
        e.preventDefault(); replayRef.current?.(); return;
      }
      if (phase === 'answered' && canRateRef.current) {
        if      (e.key === 'ArrowLeft')  { e.preventDefault(); rateRef.current?.(1); }
        else if (e.key === 'ArrowDown')  { e.preventDefault(); rateRef.current?.(2); }
        else if (e.key === 'ArrowRight') { e.preventDefault(); rateRef.current?.(4); }
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isAnswerFirst, isListen, phase, showQuit]);

  // ── Session complete (all cards rated Oikein) ────────────────────────────────
  if (liveQueue.length === 0) {
    clearSavedSession();
    // The key handler stays mounted: without this, Enter + an arrow key here
    // re-rated the last card through its stale handler and added a phantom review.
    rateRef.current = null;
    return (
      <SessionSummaryView
        sessionCards={sessionCards}
        sessionXP={sessionXP}
        plan={dailyPlan(cards.filter(c => !archived.has(c.deck || 'yleinen')), loadHistory())}
        streak={getStreak(loadHistory())}
        onDone={onDone}
        onCram={studyDeck != null ? () => onCram(studyDeck) : null}
        cramCount={cards.filter(inScope).length}
        isCram={isCram}
      />
    );
  }

  if (!card) return null;

  const cloze        = isCloze ? makeCloze(card.example, card.front) : null;
  const promptText   = (isFiEn || isListen) ? card.back  : card.front;
  const answerText   = (isFiEn || isListen) ? card.front : card.back;
  const parsedPrompt = parseBack(promptText);
  const parsedAnswer = parseBack(answerText);
  const cardStage    = card.stage || 1;
  // What the learner has to type: the matched sentence form for cloze
  // (e.g. "risen"), otherwise the headword before any " — ".
  const shortAnswerDisplay = cloze ? cloze.answer : card.front.split(' — ')[0].trim();
  const shortAnswerLower   = shortAnswerDisplay.toLowerCase();
  // Verb forms after the headword ("leer — leo, lees, …"), shown with the answer
  const frontForms         = parseBack(card.front).hint;

  // Arrow-key rating allowed only when rating buttons are visible (no pending retype)
  canRateRef.current = pendingQuality === null && !typoPending;

  // ── Undo last rating ─────────────────────────────────────────────────────────
  function undo() {
    if (!undoSnapshot) return;
    clearTimeout(undoTimerRef.current);
    setUndoSnapshot(null);
    // Drop the log row for the rating being reversed
    if (lastLogIdRef.current) { dbDeleteReviewLog(lastLogIdRef.current); lastLogIdRef.current = null; }
    recentRef.current = recentRef.current.slice(0, -1);  // un-count it for the injector
    ratedRef.current = undoSnapshot.rated;
    recordStudy(undoSnapshot.isCorrect, undoSnapshot.countsAsNew, -1);
    // Restore card to pre-rating state
    const restoredCards = cards.map(c => c.id === undoSnapshot.card.id ? undoSnapshot.card : c);
    setCards(restoredCards); saveCards(restoredCards); dbSaveCard(undoSnapshot.card);
    // Restore queue and done set
    setLiveQueue(undoSnapshot.liveQueue);
    setDoneIds(undoSnapshot.doneIds);
    setFeedbackMsg(null);
    setPhase('question'); setTyped(''); setCorrect(null); setHintShown(false);
    setLetterHintLevel(0); setRetypeValue(''); setRetypeError(false); setPendingQuality(null); setTypoPending(false);
  }

  // ── Rate card ────────────────────────────────────────────────────────────────
  function rate(quality) {
    // The queue holds a card as it was when queued, so after a requeue that copy
    // is stale. Rating from it erased the earlier miss: fail a 20-day card, get
    // it right later in the session, and it came out at 50 days.
    const cur = cards.find(c => c.id === card.id) || card;
    const stage = cur.stage || 1;
    // Only a card's first rating in a session moves its schedule. A later one
    // follows a miss: that is relearning, and the shortened interval stands.
    const first = !ratedRef.current.has(cur.id);
    const wasNew = isNew(cur);
    const countsAsNew = wasNew && first && !isCram;
    const isCorrect = quality >= 4;

    // Save snapshot BEFORE any changes so undo can fully reverse this rating
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setUndoSnapshot({ card: { ...cur }, liveQueue: [...liveQueue], doneIds: new Set(doneIds),
                      rated: new Set(ratedRef.current), isCorrect, countsAsNew });
    undoTimerRef.current = setTimeout(() => setUndoSnapshot(null), 8000);

    const active = cs => cs.filter(c => !archived.has(c.deck || 'yleinen'));
    const remainingBefore = dailyPlan(active(cards), loadHistory()).remaining;
    recentRef.current = [...recentRef.current, isCorrect].slice(-10);
    recordStudy(isCorrect, countsAsNew);
    ratedRef.current.add(cur.id);

    // Review log — written before the card is mutated so `cur` still holds the
    // pre-review state the elapsed interval is measured from.
    const logId = crypto.randomUUID();
    const now   = Date.now();
    dbLogReview({
      id: logId,
      cardId: cur.id,
      reviewedAt: now,
      rating: FSRS_RATING[quality] ?? 3,
      state: isCram ? 'cram' : !first ? 'relearn' : wasNew ? 'new' : 'review',
      direction: effectiveDir,
      elapsedDays: cur.lastReview
        ? Math.max(0, Math.round((now - cur.lastReview) / 86400000))
        : 0,
    });
    lastLogIdRef.current = logId;

    let newCards = cards;
    if (!isCram && first) {
      let updated = sm2(cur, quality);
      updated = { ...updated, stage };
      // Grammar cards have one task only; stages are for words
      if (isGrammar) { /* stays as is */ }
      else if (stage === 1 && updated.repetitions >= STAGE2_AT) {
        updated = { ...updated, stage: 2 };
        setGraduated('🎉 Sana siirtyy tuottovaiheeseen!');
        setTimeout(() => setGraduated(null), 4000);
      } else if (stage === 2 && updated.repetitions >= STAGE3_AT && makeCloze(cur.example, cur.front)) {
        // Only cards whose example sentence yields a cloze move on; the rest
        // keep practising production, which is still the right task for them.
        updated = { ...updated, stage: 3 };
        setGraduated('🎉 Sana siirtyy käyttövaiheeseen — nyt lauseyhteydessä!');
        setTimeout(() => setGraduated(null), 4000);
      }
      newCards = cards.map(c => c.id === updated.id ? updated : c);
      setCards(newCards); saveCards(newCards);
      dbSaveCard(updated);
    }

    // XP
    const xpEarned = XP_BY_Q[quality] || 1;
    const prevXP = loadXP(), newXP = prevXP + xpEarned;
    const prevLvl = getLevelIdx(prevXP), newLvl = getLevelIdx(newXP);
    saveXP(newXP);
    if (newLvl > prevLvl) setLevelUp(LEVELS[newLvl].name);
    setSessionXP(x => x + xpEarned);
    setSessionCards(n => n + 1);

    // Streak and today's goal
    const hist = loadHistory();
    const streakNow = getStreak(hist);
    let toast = null;
    if (hist[dateStr(0)]?.reviewed === 1 && STREAK_MILESTONES.includes(streakNow)) toast = `🔥 ${streakNow} päivän putki!`;
    if (remainingBefore > 0 && dailyPlan(active(newCards), hist).remaining === 0) toast = '🔥 Päivän tavoite saavutettu!';
    if (toast) { setStreakToast(toast); setTimeout(() => setStreakToast(null), 3500); }

    // Achievements
    const achVals = computeAchieveValues(newCards, hist, sessionCards + 1);
    const prevAch = loadAchievements();
    const newUnlocks = checkNewAchievements(achVals, prevAch);
    if (Object.keys(newUnlocks).length > 0) saveAchievements({ ...prevAch, ...newUnlocks });

    // Queue manipulation
    let newQueue;
    let newDone = doneIds;

    if (isCorrect) {
      newDone = new Set([...doneIds, card.id]);
      newQueue = liveQueue.slice(1);
      setDoneIds(newDone);
      setFeedbackMsg(null);
    } else {
      const offset = quality === 1
        ? Math.floor(Math.random() * 6) + 5    // Vaikea:    5–10 positions
        : Math.floor(Math.random() * 11) + 10; // Uudestaan: 10–20 positions
      const msg = quality === 1 ? '🔄 Tulee pian uudelleen' : '🔄 Tulee hetken kuluttua uudelleen';
      setFeedbackMsg(msg);
      setTimeout(() => setFeedbackMsg(null), 2500);
      const rest = liveQueue.slice(1);
      const insertAt = Math.min(offset, rest.length);
      newQueue = [...rest.slice(0, insertAt), card, ...rest.slice(insertAt)];
    }

    // Auto-inject new cards when queue drops below 20
    const { queue: injectedQueue, added } = autoInject(newQueue, newDone, newCards);
    if (added > 0) {
      setNewCardsMsg(`✨ ${added} uutta korttia lisätty`);
      setTimeout(() => setNewCardsMsg(null), 2500);
    }
    setLiveQueue(injectedQueue);
    setPhase('question'); setTyped(''); setCorrect(null); setHintShown(false);
    setLetterHintLevel(0); setRetypeValue(''); setRetypeError(false); setPendingQuality(null); setTypoPending(false);
  }

  // Arrow keys rate like the buttons: in typing modes a miss goes through the
  // retype step first. They used to call rate() directly and skip it.
  rateRef.current = isTyping ? handleFiEnRate : rate;
  replayRef.current = () => speak(isGrammar ? grammarSpeech(card) : shortAnswerDisplay, lang);

  // Called when Vaikea or Uudestaan is pressed in FI→EN mode — triggers retype first
  function handleFiEnRate(quality) {
    if (quality < 4) {
      setPendingQuality(quality);
      setRetypeValue('');
      setRetypeError(false);
      setTimeout(() => retypeRef.current?.focus(), 50);
    } else {
      rate(quality);
    }
  }

  // Retype form submit — must match correct answer to execute the pending rating
  function handleRetype(e) {
    e.preventDefault();
    if (retypeValue.trim().toLowerCase() === shortAnswerLower) {
      rate(pendingQuality);
    } else {
      setRetypeError(true);
      setRetypeValue('');
      setTimeout(() => retypeRef.current?.focus(), 50);
    }
  }

  function checkAnswer(e) {
    e.preventDefault();
    if (!typed.trim()) return;
    const grade = gradeAnswer(typed, cloze ? cloze.answer : card.front);
    setCorrect(grade !== false);
    if (grade === 'typo' || grade === 'accent') {
      // Counts as correct for scheduling, but the spelling still gets practised.
      setTypoPending(grade); setRetypeValue(''); setRetypeError(false);
    }
    setPhase('answered');
  }

  // Retype after a near-miss — unlocks the rating buttons, no rating attached yet
  function handleTypoRetype(e) {
    e.preventDefault();
    if (retypeValue.trim().toLowerCase() === shortAnswerLower) {
      setTypoPending(false); setRetypeError(false);
    } else {
      setRetypeError(true); setRetypeValue('');
      setTimeout(() => retypeRef.current?.focus(), 50);
    }
  }

  // ── Render ───────────────────────────────────────────────────────────────────
  return (
    <div className="max-w-3xl mx-auto px-4 py-8">

      {/* Save & quit dialog */}
      {showQuit && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 px-4">
          <div className="bg-gray-800 border border-gray-700 rounded-2xl p-6 max-w-sm w-full text-center shadow-2xl">
            <p className="text-white font-semibold text-lg mb-2">Lopeta sessio?</p>
            <p className="text-gray-400 text-sm mb-6">
              Edistymisesi tallennetaan — voit jatkaa siitä mihin jäit ensi kerralla.<br />
              <span className="text-gray-500 mt-1 block">({uniqueInLive} korttia kesken)</span>
            </p>
            <div className="flex gap-3">
              <button onClick={() => setShowQuit(false)}
                className="flex-1 py-2.5 bg-gray-700 hover:bg-gray-600 text-white font-medium rounded-xl transition-colors">
                Jatka
              </button>
              <button onClick={() => { saveCurrentSession(liveQueue, doneIds, seenIds); onDone(); }}
                className="flex-1 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white font-semibold rounded-xl transition-colors">
                💾 Tallenna ja lopeta
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Toasts */}
      {graduated   && <div className="mb-4 bg-amber-500/15 border border-amber-400/40 rounded-xl px-4 py-3 text-center text-amber-300 font-medium animate-pulse">{graduated}</div>}
      {levelUp     && <div className="mb-4 bg-purple-500/15 border border-purple-400/40 rounded-xl px-4 py-3 text-center text-purple-300 font-medium">⬆️ Uusi taso: {levelUp}!</div>}
      {streakToast && <div className="mb-4 bg-amber-500/15 border border-amber-400/40 rounded-xl px-4 py-3 text-center text-amber-300 font-medium">{streakToast}</div>}
      {/* Floating toasts — fixed position so they never shift the card layout */}
      {feedbackMsg && (
        <div key={feedbackMsg} className="toast-float bg-gray-800 border border-gray-600 rounded-full px-5 py-2 text-gray-300 text-sm shadow-xl">
          {feedbackMsg}
        </div>
      )}
      {newCardsMsg && (
        <div key={newCardsMsg} className="toast-float bg-green-900 border border-green-600/50 rounded-full px-5 py-2 text-green-300 text-sm shadow-xl" style={{bottom:'7rem'}}>
          {newCardsMsg}
        </div>
      )}

      {/* Session title */}
      {(() => {
        if (studyMode === 'smart') return <div className="text-amber-400 font-semibold text-sm mb-3">🔀 Älykäs kertaus</div>;
        if (isCram) return (
          <div className="text-sm mb-3">
            <span className="text-amber-400 font-semibold">🎯 Koko pakka{decks?.find(dk => dk.id === studyDeck) ? ` — ${decks.find(dk => dk.id === studyDeck).name}` : ''}</span>
            <span className="text-gray-500 text-xs ml-2">ei muuta kertausaikataulua</span>
          </div>
        );
        if (studyDeck && decks) {
          const d = decks.find(dk => dk.id === studyDeck);
          if (d) return <div className="font-semibold text-sm mb-3" style={{color: d.color}}>{d.name}</div>;
        }
        return null;
      })()}

      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={() => setShowQuit(true)}
            className="text-gray-500 hover:text-gray-300 text-sm transition-colors">
            ← Lopeta sessio
          </button>
          {undoSnapshot && (
            <button onClick={undo}
              className="flex items-center gap-1 text-xs px-2.5 py-1 bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-400 rounded-lg transition-colors font-medium">
              ↩ Peru
            </button>
          )}
          <span className="text-gray-700">|</span>
          <span className="text-gray-400 text-xs">✓ {doneIds.size} / {totalUnique}</span>
          {isGrammar
            ? <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-pink-500/20 text-pink-300">🧩 Kielioppi</span>
            : <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${
            cardStage >= 3 ? 'bg-emerald-500/20 text-emerald-300'
            : cardStage === 2 ? 'bg-purple-500/20 text-purple-300' : 'bg-blue-500/20 text-blue-300'
          }`}>
            {cardStage >= 3 ? '📝 Käyttö' : cardStage === 2 ? '✍️ Tuotto' : '🔍 Tunnistus'}
          </span>}
          {decks && card && (() => {
            const d = decks.find(dk => dk.id === (card.deck || 'yleinen'));
            return d ? (
              <span className="text-xs px-2 py-0.5 rounded-full font-medium"
                style={{backgroundColor: d.color + '33', color: d.color}}>
                {d.name}
              </span>
            ) : null;
          })()}
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => { const v = !autoSpeak; setAutoSpeak(v); saveAutoSpeak(v); if (!v) window.speechSynthesis?.cancel(); }}
            title={autoSpeak ? 'Ääntäminen käännettäessä: päällä' : 'Ääntäminen käännettäessä: pois'}
            className={`text-xs px-2.5 py-1.5 rounded-lg border transition-colors whitespace-nowrap ${
              autoSpeak ? 'bg-amber-500/15 border-amber-500/40 text-amber-300' : 'bg-gray-800 border-gray-700 text-gray-500'
            }`}>
            {autoSpeak ? '🔈 Ääni' : '🔇 Ääni'}
          </button>
          <DirectionToggle direction={direction} setDirection={setDirection} code={L.code} />
        </div>
      </div>

      {/* Queue status */}
      <div className="text-gray-600 text-xs mb-3">
        🔄 {uniqueInLive} kesken{!isCram && <> · 📚 {newLeftCount} uutta tänään jäljellä</>}
      </div>

      {/* Progress bar */}
      <div className="w-full bg-gray-800 rounded-full h-1.5 mb-8">
        <div className="bg-amber-500 h-1.5 rounded-full transition-all"
          style={{ width: `${progressPct}%` }} />
      </div>

      {isGrammar ? (
        <GrammarExercise card={card} phase={phase} lang={lang} cram={isCram}
          onAnswered={ok => { setCorrect(ok); setPhase('answered'); }} onRate={rate} />
      ) : isTyping ? (
        <>
          <div className="bg-gray-800 rounded-2xl p-8 mb-6 border border-gray-700 min-h-[150px] flex flex-col items-center justify-center gap-3">
            {isListen ? (
              /* Listening card: the word is only ever heard, never shown */
              <>
                <p className="text-gray-500 text-xs uppercase tracking-wider">Kuuntele ja kirjoita</p>
                <button type="button" onClick={() => speak(shortAnswerDisplay, lang)}
                  className="w-20 h-20 rounded-full bg-amber-500/15 border-2 border-amber-500/40 hover:bg-amber-500/25 hover:border-amber-400 text-4xl transition-colors flex items-center justify-center"
                  title="Toista (Ctrl+välilyönti)">
                  🔊
                </button>
                <p className="text-gray-600 text-xs">Paina tai Ctrl+välilyönti kuullaksesi uudelleen</p>
              </>
            ) : cloze ? (
              <>
                <p className="text-gray-500 text-xs uppercase tracking-wider">Täydennä lause</p>
                <p className="text-xl text-white text-center leading-relaxed font-mono">{cloze.sentence}</p>
                <p className="text-amber-200/80 text-base text-center">{parseBack(card.back).main}</p>
                <button onClick={() => speak(card.example, lang)} className="text-gray-500 hover:text-amber-400 text-xl transition-colors" title="Kuuntele lause">🔊</button>
              </>
            ) : (
              <>
                <p className="text-xl text-amber-200 text-center leading-relaxed">{parsedPrompt.main}</p>
                <button onClick={() => speak(answerText, lang)} className="text-gray-500 hover:text-amber-400 text-xl transition-colors" title="Kuuntele">🔊</button>
              </>
            )}
            {isListen && (hintShown
              ? <p className="text-amber-200/80 text-base text-center">{parseBack(card.back).main}</p>
              : <button onClick={() => { setHintShown(true); inputRef.current?.focus(); }}
                  className="text-gray-500 text-xs border border-gray-700 hover:border-amber-500/50 hover:text-amber-400 rounded-lg px-3 py-1.5 transition-colors">
                  💡 Näytä merkitys
                </button>
            )}
            {!cloze && !isListen && parsedPrompt.hint && (hintShown
              ? <p className="text-gray-400 text-sm text-center italic">{parsedPrompt.hint}</p>
              : <button onClick={() => { setHintShown(true); inputRef.current?.focus(); }}
                  className="text-gray-500 text-xs border border-gray-700 hover:border-amber-500/50 hover:text-amber-400 rounded-lg px-3 py-1.5 transition-colors">
                  💡 Näytä vinkki
                </button>
            )}
          </div>
          {phase === 'question' ? (
            <form onSubmit={checkAnswer} className="space-y-3">
              <input ref={inputRef} value={typed} onChange={e => setTyped(e.target.value)}
                className="w-full bg-gray-800 border border-gray-700 rounded-xl px-4 py-3 text-white text-lg focus:outline-none focus:border-amber-500 transition-colors"
                placeholder={`Kirjoita ${L.adj} vastaus…`} autoComplete="off" spellCheck="false" />
              <AccentBar chars={L.accents} inputRef={inputRef} value={typed} setValue={setTyped} />
              {/* Letter hint row */}
              <div className="flex items-center gap-3">
                <button type="button"
                  onClick={() => { setLetterHintLevel(l => Math.min(l + 1, shortAnswerDisplay.length)); inputRef.current?.focus(); }}
                  className="py-2 px-4 bg-gray-700 hover:bg-gray-600 text-gray-300 text-sm rounded-xl transition-colors flex-shrink-0">
                  💡 Auta
                </button>
                {letterHintLevel > 0 && (
                  <span className="font-mono text-lg text-amber-300 tracking-widest">
                    {shortAnswerDisplay.slice(0, letterHintLevel)}
                    <span className="text-gray-600">{'_'.repeat(Math.max(0, shortAnswerDisplay.length - letterHintLevel))}</span>
                  </span>
                )}
              </div>
              <button type="submit" disabled={!typed.trim()}
                className="w-full py-3 bg-amber-500 hover:bg-amber-400 disabled:bg-gray-700 disabled:text-gray-500 text-gray-900 font-bold rounded-xl transition-colors">
                Tarkista
              </button>
            </form>
          ) : typoPending ? (
            /* Near-miss: one character off. Correct for scheduling, rewrite required. */
            <form onSubmit={handleTypoRetype} className="space-y-3">
              <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl px-5 py-4 text-center">
                <span className="font-semibold text-amber-300">{typoPending === 'accent' ? '≈ Tarkista aksentit' : '≈ Melkein oikein'}</span>
                <span className="ml-2 text-amber-200/70">— kirjoitit: „{typed}"</span>
                <p className="text-gray-400 text-sm mt-2">
                  Oikea kirjoitusasu: <span className="text-white font-semibold">{shortAnswerDisplay}</span>
                </p>
              </div>
              <p className="text-gray-400 text-sm text-center">✍️ Kirjoita se vielä oikein:</p>
              <input
                ref={retypeRef}
                value={retypeValue}
                onChange={e => { setRetypeValue(e.target.value); setRetypeError(false); }}
                autoFocus
                className={`w-full bg-gray-800 rounded-xl px-4 py-3 text-white text-lg focus:outline-none transition-colors ${retypeError ? 'border-2 border-red-500' : 'border border-gray-600 focus:border-amber-500'}`}
                placeholder={`Kirjoita ${L.adj} vastaus…`}
                autoComplete="off" spellCheck="false"
              />
              <AccentBar chars={L.accents} inputRef={retypeRef} value={retypeValue} setValue={setRetypeValue} />
              {retypeError && <p className="text-red-400 text-xs text-center">Ei täsmää — yritä uudelleen</p>}
              <button type="submit" disabled={!retypeValue.trim()}
                className="w-full py-3 bg-amber-500 hover:bg-amber-400 disabled:bg-gray-700 disabled:text-gray-500 text-gray-900 font-bold rounded-xl transition-colors">
                Vahvista
              </button>
            </form>
          ) : pendingQuality !== null ? (
            /* Retype reinforcement — shown after pressing Vaikea or Uudestaan */
            <form onSubmit={handleRetype} className="space-y-3">
              <div className="bg-gray-800 border border-gray-700 rounded-2xl p-6 text-center">
                {cloze ? (
                  /* The blanked sentence is still visible just above — don't repeat it */
                  <>
                    <p className="text-gray-400 text-xs mb-1">Kirjoita puuttuva sana:</p>
                    <p className="text-lg text-amber-200 font-medium">{parseBack(card.back).main}</p>
                  </>
                ) : (
                  <>
                    <p className="text-gray-400 text-xs mb-2">Kirjoita {L.ess}:</p>
                    <p className="text-xl text-amber-200 font-medium">{parsedPrompt.main}</p>
                  </>
                )}
              </div>
              <input
                ref={retypeRef}
                value={retypeValue}
                onChange={e => { setRetypeValue(e.target.value); setRetypeError(false); }}
                className={`w-full bg-gray-800 rounded-xl px-4 py-3 text-white text-lg focus:outline-none transition-colors ${retypeError ? 'border-2 border-red-500' : 'border border-gray-600 focus:border-amber-500'}`}
                placeholder={`Kirjoita ${L.adj} vastaus…`}
                autoComplete="off" spellCheck="false"
              />
              <AccentBar chars={L.accents} inputRef={retypeRef} value={retypeValue} setValue={setRetypeValue} />
              {retypeError && <p className="text-red-400 text-xs text-center">Ei täsmää — yritä uudelleen</p>}
              <button type="submit" disabled={!retypeValue.trim()}
                className="w-full py-3 bg-amber-500 hover:bg-amber-400 disabled:bg-gray-700 disabled:text-gray-500 text-gray-900 font-bold rounded-xl transition-colors">
                Vahvista
              </button>
              {retypeError && (
                <button type="button" onClick={() => rate(pendingQuality)}
                  className="w-full py-2 text-gray-500 hover:text-gray-300 text-sm transition-colors">
                  Ohita ja jatka →
                </button>
              )}
            </form>
          ) : (
            /* Normal answered view — result + rating buttons */
            <div className="space-y-4">
              {correct ? (
                <div className="bg-green-500/10 border border-green-500/40 rounded-xl px-5 py-4 text-green-400 text-center">
                  <span className="font-semibold text-green-300">✓ Oikein!</span>
                  <span className="ml-2">„{typed}"</span>
                  {frontForms && <p className="text-gray-300 text-sm mt-2">{card.front}</p>}
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="bg-red-500/10 border border-red-500/40 rounded-xl px-5 py-4 text-red-400 text-center">
                    <span className="font-semibold text-red-300">✗ Väärin</span>
                    <span className="ml-2">— kirjoitit: „{typed}"</span>
                  </div>
                  <div className="bg-gray-800 border border-gray-700 rounded-xl px-5 py-3 text-center">
                    <span className="text-gray-400 text-sm">Oikea vastaus: </span>
                    <span className="text-white font-semibold">{cloze ? cloze.answer : answerText}</span>
                    {cloze && frontForms && <p className="text-gray-400 text-sm mt-1">{card.front}</p>}
                  </div>
                </div>
              )}
              {card.example && (
                <p className="text-gray-500 text-xs italic text-center">„{card.example}"</p>
              )}
              <RatingButtons onRate={handleFiEnRate} cram={isCram} />
            </div>
          )}
        </>
      ) : (
        <>
          <div key={card.id} className="flip-card w-full mb-8" style={{ minHeight: 200 }}>
            <div className={`flip-inner w-full h-full relative ${phase === 'answered' ? 'flipped' : ''}`} style={{ minHeight: 200 }}>
              <div className="flip-front absolute inset-0 bg-gray-800 rounded-2xl flex flex-col items-center justify-center p-8 cursor-pointer border border-gray-700 hover:border-amber-500/50 transition-colors"
                onClick={() => setPhase('answered')}>
                <p className="text-2xl font-semibold text-white text-center">{parsedPrompt.main}</p>
                {parsedPrompt.hint && <p className="text-gray-300 text-base text-center mt-2">{parsedPrompt.hint}</p>}
                <button onClick={e => { e.stopPropagation(); speak(promptText, lang); }} className="text-gray-500 hover:text-amber-400 text-xl transition-colors mt-2" title="Kuuntele">🔊</button>
                {phase === 'question' && <p className="text-gray-500 text-sm mt-4">Klikkaa tai paina ↑ / Enter</p>}
              </div>
              <div className="flip-back absolute inset-0 bg-gray-800 rounded-2xl flex flex-col items-center justify-center gap-3 p-8 border border-amber-500/30 cursor-pointer hover:border-amber-400/50 transition-colors"
                onClick={() => setPhase('question')} title="Klikkaa tai paina Enter kääntääksesi takaisin">
                <p className="text-xl text-amber-200 text-center leading-relaxed">{parsedAnswer.main}</p>
                {parsedAnswer.hint && (hintShown
                  ? <p className="text-gray-400 text-sm text-center italic">{parsedAnswer.hint}</p>
                  : <button onClick={e => { e.stopPropagation(); setHintShown(true); }}
                      className="text-gray-500 text-xs border border-gray-700 hover:border-amber-500/50 hover:text-amber-400 rounded-lg px-3 py-1.5 transition-colors">
                      💡 Näytä vinkki
                    </button>
                )}
                {card.example && phase === 'answered' && (
                  <p className="text-gray-500 text-xs italic mt-2 text-center">„{card.example}"</p>
                )}
                <p className="text-gray-600 text-xs mt-1">↩ klikkaa tai Enter palataksesi</p>
              </div>
            </div>
          </div>
          {phase === 'question' ? (
            <button onClick={() => setPhase('answered')}
              className="w-full py-3 bg-gray-700 hover:bg-gray-600 text-white rounded-xl transition-colors flex items-center justify-center gap-2">
              Näytä vastaus
              <span className="text-gray-500 text-xs border border-gray-600 rounded px-1.5 py-0.5">↑</span>
              <span className="text-gray-500 text-xs border border-gray-600 rounded px-1.5 py-0.5">Enter</span>
            </button>
          ) : (
            <RatingButtons onRate={rate} cram={isCram} />
          )}
        </>
      )}
    </div>
  );
}
