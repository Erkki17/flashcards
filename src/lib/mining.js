// Sentence mining: a card made from a sentence met in real reading or listening.
// The word or phrase becomes the front, the sentence the example — which is
// what the cloze stage is built from, so the word is later practised in the
// very context it was found in.

// Words (letters with inner apostrophes or hyphens, or numbers) and everything
// between them, in order, so the sentence can be rebuilt from the tokens.
const WORD = /\p{L}[\p{L}\p{M}]*(?:['’-]\p{L}[\p{L}\p{M}]*)*|\p{N}+(?:[.,]\p{N}+)*/gu;

export function tokenize(sentence) {
  const tokens = [];
  let last = 0;
  for (const m of sentence.matchAll(WORD)) {
    if (m.index > last) tokens.push({ text: sentence.slice(last, m.index), word: false, start: last, end: m.index });
    tokens.push({ text: m[0], word: true, start: m.index, end: m.index + m[0].length });
    last = m.index + m[0].length;
  }
  if (last < sentence.length) tokens.push({ text: sentence.slice(last), word: false, start: last, end: sentence.length });
  return tokens;
}

// Tapping words: the first tap picks a word, a tap elsewhere stretches the
// selection to it, a tap inside starts over from that word, and tapping the
// only selected word clears it. Indexes are token indexes.
export function nextSelection(sel, i) {
  if (!sel) return [i, i];
  const [a, b] = sel;
  if (a === i && b === i) return null;
  if (i < a) return [i, b];
  if (i > b) return [a, i];
  return [i, i];
}

export function selectionText(sentence, tokens, sel) {
  if (!sel) return '';
  return sentence.slice(tokens[sel[0]].start, tokens[sel[1]].end);
}

// Pasted text often carries quotes, line breaks and doubled spaces.
export function cleanSentence(text) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^["'“”„«»]+|["'“”„«»]+$/g, '')
    .trim();
}

// The front as a card should hold it: lower case, except "I" and words that
// are capitalised mid-sentence (names, acronyms) — those keep their case.
export function frontFromSelection(text, startsSentence) {
  return text.split(' ').map((w, i) => {
    if (w === 'I' || /^\p{Lu}{2,}$/u.test(w)) return w;
    if (i === 0 && startsSentence) return w.toLowerCase();
    return /^\p{Lu}/u.test(w) ? w : w.toLowerCase();
  }).join(' ');
}

// A card with the same front in the same deck — likely mined before
export function findDuplicate(cards, front, deck) {
  const f = front.trim().toLowerCase();
  if (!f) return null;
  return cards.find(c => (c.deck || 'yleinen') === deck && c.front.split(' — ')[0].trim().toLowerCase() === f) || null;
}

// Shared from another app (Android share sheet → the installed app): the text
// arrives as ?text=, sometimes with the page's title or URL instead.
export function sharedTextFromUrl(href) {
  const p = new URL(href).searchParams;
  const parts = ['text', 'title'].map(k => p.get(k)).filter(Boolean);
  if (!parts.length) return null;
  // Some apps add the page URL to the text; it isn't part of the sentence
  return cleanSentence(parts[0].replace(/https?:\/\/\S+/g, '')) || null;
}
