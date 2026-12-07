import { useEffect, useRef, useState } from 'react';
import { isAuthRetryableFetchError } from '@supabase/supabase-js';
import { AddCardView } from './components/AddCardView.jsx';
import { AuthView } from './components/AuthView.jsx';
import { DecksView } from './components/DecksView.jsx';
import { GrammarView } from './components/GrammarView.jsx';
import { HomeView } from './components/HomeView.jsx';
import { ImportView } from './components/ImportView.jsx';
import { ManageView } from './components/ManageView.jsx';
import { NavBar } from './components/NavBar.jsx';
import { StatsView } from './components/StatsView.jsx';
import { StudyView } from './components/StudyView.jsx';
import { PRELOADED } from './data/preloaded.js';
import { DECKS_KEY, DEFAULT_DECKS, adoptOrphanDecks, archivedDeckIds, loadDeckTombs, loadDecks, mergeDecks, saveDecks } from './lib/decks.js';
import { loadHistory, saveHistory } from './lib/progress.js';
import { dailyPlan, newCard } from './lib/srs.js';
import { clearSavedSession, loadCards, loadDirection, loadSavedSession, saveCards } from './lib/storage.js';
import { _session, sb, setSession } from './lib/supabase.js';
import { sharedTextFromUrl } from './lib/mining.js';
import { capIntervalsOnce, dbLoadCards, dbLoadReviewStats, dbSaveCard, flushOutbox, loadAccountMeta, mergeCloudCards, syncDecks } from './lib/sync.js';

// ── App ───────────────────────────────────────────────────────────────────────

const OFFLINE_MSG = 'Ei yhteyttä — käytetään tämän laitteen kortteja. Muutokset lähetetään, kun yhteys palaa.';
const RESUME_SYNC_MS = 30 * 60 * 1000;   // back in the foreground after this long → fetch other devices' work

// supabase-js keeps the login in localStorage under sb-<project>-auth-token
function hasStoredLogin() {
  return Object.keys(localStorage).some(k => /^sb-.+-auth-token$/.test(k));
}

export function App() {
  const [authState,  setAuthState]  = useState('loading'); // 'loading' | 'anon' | 'auth'
  const [cards,      setCards]      = useState([]);
  const [syncing,    setSyncing]    = useState(false);
  const [syncError,  setSyncError]  = useState(null);
  const [view,       setView]       = useState(() => sharedTextFromUrl(window.location.href) ? 'add' : 'home');
  const [editCard,   setEditCard]   = useState(null);
  const [direction,  setDirection]  = useState(loadDirection);
  const [decks,      setDecks]      = useState(() => {
    const stored = loadDecks();
    if (!localStorage.getItem(DECKS_KEY)) { saveDecks(DEFAULT_DECKS); return DEFAULT_DECKS; }
    return stored;
  });
  const [studyDeck,     setStudyDeck]     = useState(null);
  const [studyMode,     setStudyMode]     = useState('deck'); // 'deck' | 'smart' | 'cram'
  const [cramRun,       setCramRun]       = useState(0);      // new key = fresh queue on restart
  const [savedSession,  setSavedSession]  = useState(loadSavedSession);
  // Text shared from another app (Android share sheet) opens the sentence miner
  const [sharedText,    setSharedText]    = useState(() => {
    const text = sharedTextFromUrl(window.location.href);
    if (text) history.replaceState(null, '', window.location.pathname);
    return text;
  });
  const syncingRef  = useRef(false);   // one sync at a time
  const lastSyncRef = useRef(0);
  const viewRef     = useRef(view);
  viewRef.current   = view;

  useEffect(() => {
    // Timeout: if auth hangs for 8 s, fall through to anon (shows login screen)
    const authTimeout = setTimeout(() => setAuthState(s => s === 'loading' ? 'anon' : s), 8000);

    // Local-first: with a saved login and cards on this device, show them at
    // once and let the cloud sync follow. Offline, an expired token can't be
    // refreshed and getSession returns no session (after up to ~30 s of
    // retries) — the app keeps working from this device's copy instead of
    // dropping to the login screen, and the outbox sends the changes later.
    const local = hasStoredLogin() ? loadCards() : null;
    if (local) { setCards(local); setAuthState('auth'); }

    sb.auth.getSession()
      .then(({ data: { session }, error }) => {
        clearTimeout(authTimeout);
        setSession(session);
        if (session) { setAuthState('auth'); syncFromSupabase(); }
        else if (local && (!navigator.onLine || isAuthRetryableFetchError(error))) setSyncError(OFFLINE_MSG);
        else setAuthState('anon');
      })
      .catch(() => {
        clearTimeout(authTimeout);
        if (local) setSyncError(OFFLINE_MSG); else setAuthState('anon');
      });

    const { data: { subscription } } = sb.auth.onAuthStateChange((event, session) => {
      if (session) {
        setSession(session);
        setAuthState('auth');
        if (event === 'SIGNED_IN') syncFromSupabase();
      } else if (event === 'SIGNED_OUT') {
        // Only a real sign-out logs out. A null session can also mean the token
        // couldn't be refreshed offline, and that must not end the offline use.
        setSession(null);
        setAuthState('anon');
        setCards([]);
      }
    });
    return () => { clearTimeout(authTimeout); subscription.unsubscribe(); };
  }, []);

  async function syncFromSupabase() {
    if (syncingRef.current) return;
    syncingRef.current = true;
    setSyncing(true);
    setSyncError(null);
    try {
      // Verify session first
      const { data: { session } } = await sb.auth.getSession();
      if (!session) {
        setSyncError(navigator.onLine ? 'Ei istuntoa — kirjaudu uudelleen sisään' : OFFLINE_MSG);
        return;
      }
      setSession(session);

      // Decks first, so cards from a deck made on another device find it
      const meta = await loadAccountMeta();
      const mergedDecks = await syncDecks(loadDecks(), meta);
      if (mergedDecks) { setDecks(mergedDecks); saveDecks(mergedDecks); }

      // Send what failed earlier before loading, or the load would overwrite it
      const local = loadCards() || [];
      const pending = await flushOutbox(local);

      const [{ cards: dbCards, errorMsg }, stats] = await Promise.all([dbLoadCards(), dbLoadReviewStats()]);
      if (stats) saveHistory(stats.history);   // day totals and streak, before the re-render below
      if (dbCards === null) {
        // Network error — fall back to localStorage
        const fallback = local.length ? local : PRELOADED.map(p => newCard(p.front, p.back, p.example, p.deck||'yleinen'));
        setCards(fallback); saveCards(fallback);
        const waiting = pending.cards.length + pending.deletes.length + pending.logs.length;
        setSyncError(`Ei yhteyttä pilveen (${errorMsg}) — käytetään tämän laitteen kortteja`
          + (waiting > 0 ? `, ${waiting} muutosta odottaa lähetystä` : ''));
        return;
      }
      if (dbCards.length === 0) {
        // First login — migrate any existing localStorage cards (including deck/stage/example)
        const toUpload = local.length > 0
          ? local
          : PRELOADED.map(p => newCard(p.front, p.back, p.example, p.deck||'yleinen'));
        await Promise.all(toUpload.map(c => dbSaveCard(c)));
        setCards(toUpload); saveCards(toUpload);
      } else {
        // Read local again: the app stays usable while the load is under way
        const { merged: fromCloud, newer } = mergeCloudCards(dbCards, loadCards() || [], pending);
        newer.forEach(c => dbSaveCard(c));    // the cloud catches up with this device
        const merged = await capIntervalsOnce(fromCloud, meta);
        setCards(merged); saveCards(merged);
      }
      lastSyncRef.current = Date.now();
      const waiting = pending.cards.length + pending.deletes.length + pending.logs.length;
      if (waiting > 0) setSyncError(`${waiting} muutosta odottaa lähetystä — ne lähetetään, kun yhteys toimii`);
    } catch(e) {
      setSyncError('Virhe: ' + e.message);
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }

  // Deck edits are saved here at once and merged into the account in the
  // background. The result is merged with whatever is local by then, so a
  // quicker second edit isn't overwritten by the first one's reply.
  function changeDecks(updated) {
    setDecks(updated); saveDecks(updated);
    syncDecks(updated).then(m => {
      if (!m) return;
      const next = mergeDecks(m, loadDecks(), loadDeckTombs());
      setDecks(next); saveDecks(next);
    });
  }

  // Back online: send what waited and pick up other devices' changes. The
  // installed app also stays open for days, so coming back to the foreground
  // after a while syncs too — but not mid-session, where the cards in play
  // would change under the learner.
  useEffect(() => {
    const onOnline = () => {
      if (!hasStoredLogin()) return;
      if (viewRef.current === 'study') flushOutbox(loadCards() || []);
      else syncFromSupabase();
    };
    const onVisible = () => {
      if (document.visibilityState !== 'visible' || !navigator.onLine || !_session) return;
      if (viewRef.current !== 'study' && Date.now() - lastSyncRef.current > RESUME_SYNC_MS) syncFromSupabase();
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  function handleStudyDeck(deckId) {
    clearSavedSession(); setSavedSession(null);
    setStudyDeck(deckId); setStudyMode('deck'); setView('study');
  }

  function handleCramDeck(deckId) {
    clearSavedSession(); setSavedSession(null);
    setStudyDeck(deckId); setStudyMode('cram'); setCramRun(n => n + 1); setView('study');
  }

  function handleSmartStudy() {
    clearSavedSession(); setSavedSession(null);
    setStudyDeck(null); setStudyMode('smart'); setView('study');
  }

  function handleResume() {
    if (savedSession) {
      setStudyDeck(savedSession.studyDeck || null);
      setStudyMode(savedSession.studyMode || 'deck');
    }
    setView('study');
  }

  function handleDismissSession() {
    clearSavedSession(); setSavedSession(null);
  }

  function handleStudyDone() {
    setStudyDeck(null); setStudyMode('deck');
    setSavedSession(loadSavedSession()); // reload — may have been saved on quit
    setView('home');
  }

  // A shared sentence is offered once; leaving the screen drops it
  useEffect(() => { if (view !== 'add' && sharedText) setSharedText(null); }, [view]);

  useEffect(() => {
    const next = adoptOrphanDecks(decks, cards);
    if (next !== decks) { setDecks(next); saveDecks(next); }
  }, [cards]);

  // Archived decks are left out of every count and review on the home and
  // stats screens; Kortit still lists all cards.
  const archived    = archivedDeckIds(decks);
  const activeCards = cards.filter(c => !archived.has(c.deck || 'yleinen'));
  const dueCount    = dailyPlan(activeCards, loadHistory()).remaining;

  if (authState === 'loading') return (
    <div className="min-h-screen bg-gray-900 flex items-center justify-center">
      <div className="text-center">
        <div className="text-4xl font-bold text-amber-400 mb-3">Flashcards</div>
        <div className="text-gray-500 text-sm animate-pulse">Ladataan…</div>
      </div>
    </div>
  );

  if (authState === 'anon') return <AuthView />;

  return (
    <div className="min-h-screen bg-gray-900 text-white">
      <NavBar view={view} setView={setView} dueCount={dueCount}
        email={_session?.user?.email} syncing={syncing} onSync={syncFromSupabase} />
      {syncing && (
        <div className="bg-amber-500/10 border-b border-amber-500/20 text-amber-400/80 text-xs text-center py-1.5">
          Synkronoidaan pilven kanssa…
        </div>
      )}
      {syncError && (
        <div className="bg-red-900/40 border-b border-red-500/30 text-red-400 text-xs text-center py-2 flex items-center justify-center gap-3">
          ⚠️ {syncError}
          <button onClick={() => { setSyncError(null); syncFromSupabase(); }}
            className="underline text-red-300 hover:text-red-200">Yritä uudelleen</button>
        </div>
      )}
      <main>
        {view === 'home'    && <HomeView cards={activeCards} setView={setView} direction={direction} setDirection={setDirection} decks={decks} onStudyDeck={handleStudyDeck} onCramDeck={handleCramDeck} onSmartStudy={handleSmartStudy} savedSession={savedSession} onResume={handleResume} onDismissSession={handleDismissSession} />}
        {view === 'study'   && <StudyView key={`${studyMode}:${studyDeck}:${cramRun}`} cards={cards} setCards={setCards} direction={direction} setDirection={setDirection} onDone={handleStudyDone} onCram={handleCramDeck} studyDeck={studyDeck} studyMode={studyMode} decks={decks} savedSession={savedSession} />}
        {view === 'add'     && <AddCardView cards={cards} setCards={setCards} editCard={editCard} setEditCard={setEditCard} decks={decks} sharedText={sharedText} />}
        {view === 'import'  && <ImportView cards={cards} setCards={setCards} decks={decks} />}
        {view === 'manage'  && <ManageView cards={cards} setCards={setCards} setEditCard={setEditCard} setView={setView} decks={decks} />}
        {view === 'decks'   && <DecksView cards={cards} setCards={setCards} decks={decks} setDecks={changeDecks} />}
        {view === 'stats'   && <StatsView cards={activeCards} decks={decks} />}
        {view === 'grammar' && <GrammarView cards={cards} setCards={setCards} decks={decks} setDecks={changeDecks} onStudyDeck={handleStudyDeck} />}
      </main>
    </div>
  );
}
