// Decks: the defaults, languages, archiving, placeholders for unknown deck ids,
// and the merge of two devices' deck lists.

// Decks used to live only in localStorage, so each device had its own list and
// a deck made on the phone was unknown on the laptop. They now also live in the
// account's user_metadata, which needs no table. Each deck carries updatedAt and
// a deletion leaves a tombstone, so two devices' lists merge instead of the last
// writer erasing the other's changes.
export const DECK_TOMBS_KEY = 'flashcards_deck_tombstones_v1';
export function loadDeckTombs() {
  try { return JSON.parse(localStorage.getItem(DECK_TOMBS_KEY) || '{}'); } catch { return {}; }
}
export function saveDeckTombs(t) { localStorage.setItem(DECK_TOMBS_KEY, JSON.stringify(t)); }

export function mergeDecks(remote, local, tombs) {
  const byId = new Map();
  for (const d of [...remote, ...local]) {
    const prev = byId.get(d.id);
    const t = d.updatedAt || 0, pt = prev ? prev.updatedAt || 0 : -1;
    // On a tie a real deck beats a placeholder adopted from its cards
    if (t > pt || (t === pt && prev.adopted && !d.adopted)) byId.set(d.id, d);
  }
  return [...byId.values()].filter(d => !((tombs[d.id] || 0) > (d.updatedAt || 0)));
}

export const DECKS_KEY    = 'flashcards_decks_v1';
export const LAST_DECK_KEY = 'flashcards_last_deck';

// Target languages. A deck carries one; everything language-specific (voice,
// labels, the accent keys under the answer box) is read from here.
export const LANGS = {
  en: { tts: 'en-US', code: 'EN', name: 'englanti', adj: 'englanninkielinen', ess: 'englanniksi', accents: [] },
  es: { tts: 'es-ES', code: 'ES', name: 'espanja',  adj: 'espanjankielinen',  ess: 'espanjaksi',
        accents: ['á', 'é', 'í', 'ó', 'ú', 'ñ', 'ü', '¿', '¡'] },
};
export function deckLang(decks, deckId) {
  const d = (decks || []).find(x => x.id === (deckId || 'yleinen'));
  return (d && LANGS[d.lang]) ? d.lang : 'en';
}

// Kept out of the smart mix by default: two languages interleaved early on
// invite cross-language interference. Toggle per deck in Pakat.
export const SPANISH_DECK = { id:'espanja', name:'🇪🇸 Espanja', color:'#E11D48', lang:'es', smart:false };
export const DECKS_ES_KEY = 'flashcards_decks_es_v1';
// Spanish study has ended: every Spanish deck is archived once, on each device.
export const DECKS_ARCHIVE_ES_KEY = 'flashcards_decks_archive_es_v1';

// An archived deck keeps its cards and progress but is left out of every review
// and count; its cards stay findable in Kortit. Archived and restored in Pakat.
export function archivedDeckIds(decks) {
  return new Set((decks || []).filter(d => d.archived).map(d => d.id));
}

// Decks live in localStorage, so a deck created on another device arrives here
// only as its cards' deck id. Without a deck those cards are invisible in the
// deck lists, read with the English voice and pulled into smart review. Adopt
// each unknown id as a deck. The language is a guess from the id (built from
// the deck name) or from how many of its cards look Spanish.
export const ES_HINT = /[ñ¿¡áéíóú]|\b(el|la|los|las|del|que|es|soy|eres|estoy|son|un|una|por|para|con|muy|hoy|vamos|voy)\b/i;
export function adoptOrphanDecks(decks, cards) {
  const known = new Set(decks.map(d => d.id));
  const orphans = new Map();
  for (const c of cards) {
    const id = c.deck || 'yleinen';
    if (known.has(id)) continue;
    if (!orphans.has(id)) orphans.set(id, []);
    orphans.get(id).push(c);
  }
  if (orphans.size === 0) return decks;
  const adopted = [...orphans].map(([id, cs]) => {
    const words = id.replace(/_\d{10,}$/, '').replace(/_+/g, ' ').trim() || id;
    const looksEs = /espanj|spanish/i.test(id)
      || cs.filter(c => ES_HINT.test(c.front)).length >= cs.length * 0.3;
    const lang = looksEs ? 'es' : 'en';
    return { id, name: `📁 ${words[0].toUpperCase()}${words.slice(1)}`, color: '#6B7280',
             lang, smart: lang === 'en', archived: lang === 'es', adopted: true, updatedAt: 0 };
  });
  return [...decks, ...adopted];
}

export const DEFAULT_DECKS = [
  { id:'rahoitus',    name:'🏦 Rahoitus',    color:'#F59E0B' },
  { id:'kurssikirja', name:'📚 Kurssikirja', color:'#3B82F6' },
  { id:'matkailu',    name:'✈️ Matkailu',    color:'#10B981' },
  { id:'akateeminen', name:'📝 Akateeminen', color:'#8B5CF6' },
  { id:'kielioppi',   name:'🔤 Kielioppi',   color:'#EF4444' },
  SPANISH_DECK,
  { id:'yleinen',     name:'📦 Yleinen',      color:'#6B7280' },
];

// Deck helpers
export function loadDecks() {
  let decks;
  try { decks = JSON.parse(localStorage.getItem(DECKS_KEY)||'null') || DEFAULT_DECKS; }
  catch { decks = DEFAULT_DECKS; }
  if (!localStorage.getItem(DECKS_ES_KEY)) {
    if (!decks.some(d => d.id === SPANISH_DECK.id)) {
      const i = decks.findIndex(d => d.id === 'yleinen');
      decks = i === -1 ? [...decks, SPANISH_DECK]
                       : [...decks.slice(0, i), SPANISH_DECK, ...decks.slice(i)];
    }
    localStorage.setItem(DECKS_ES_KEY, '1');
    localStorage.setItem(DECKS_KEY, JSON.stringify(decks));
  }
  if (!localStorage.getItem(DECKS_ARCHIVE_ES_KEY)) {
    decks = decks.map(d => d.lang === 'es' ? { ...d, archived: true, updatedAt: d.updatedAt || 1 } : d);
    localStorage.setItem(DECKS_ARCHIVE_ES_KEY, '1');
    localStorage.setItem(DECKS_KEY, JSON.stringify(decks));
  }
  return decks;
}
export function saveDecks(d) { localStorage.setItem(DECKS_KEY, JSON.stringify(d)); }
export function loadLastDeck() { return localStorage.getItem(LAST_DECK_KEY)||'yleinen'; }
export function saveLastDeck(id) { localStorage.setItem(LAST_DECK_KEY, id); }
export function getDeckById(decks, id) { return decks.find(d=>d.id===id) || decks.find(d=>d.id==='yleinen') || decks[0]; }
export function getDeckColor(decks, id) { return getDeckById(decks,id)?.color||'#6B7280'; }
