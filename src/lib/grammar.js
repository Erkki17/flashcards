// Grammar exercises as cards, so they are scheduled, counted and logged like
// words. No extra column is needed — the format lives in the card's text:
//   front    the exercise, one or more ___ blanks, optionally ending in
//            choices: "She ___ to work every day. [go | goes]"
//   back     the answer per blank, separated by " | "; alternatives for one
//            blank by "/": "went | gone", "haven't/have not"
//   example  a short explanation in Finnish, shown after answering
import { GRAMMAR_DRILLS } from '../data/grammar.js';
import { newCard } from './srs.js';

export const BLANK = '___';
const CHOICES = /\s*\[([^\]]+)\]\s*$/;

export function isGrammarCard(card) {
  return !!card?.front && card.front.includes(BLANK);
}

export function parseGrammar(card) {
  const m = card.front.match(CHOICES);
  const text = m ? card.front.slice(0, m.index) : card.front;
  return {
    parts:   text.split(BLANK),                       // blanks sit between the parts
    options: m ? m[1].split('|').map(o => o.trim()).filter(Boolean) : null,
    answers: card.back.split('|').map(a => a.split('/').map(x => x.trim()).filter(Boolean)),
    explain: card.example || null,
  };
}

// Grammar is exact: one letter is the whole point (go / goes, in / on), so no
// typo tolerance. Case, spacing and curly apostrophes don't matter.
const norm = s => String(s).toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim();

export function gradeGrammar(card, inputs) {
  const { answers } = parseGrammar(card);
  const perBlank = answers.map((alts, i) => alts.some(a => norm(a) === norm(inputs[i] ?? '')));
  return { correct: perBlank.every(Boolean), perBlank };
}

// The sentence with the right answers in place, for display and speech
export function filledSentence(card) {
  const { parts, answers } = parseGrammar(card);
  return parts.map((p, i) => p + (i < answers.length ? answers[i][0] : '')).join('');
}

// ── Topics ────────────────────────────────────────────────────────────────────
// Each topic is a deck of its own, so it can be studied alone and shows up in
// Pakat and Tilastot. Card ids are fixed per exercise: adding a topic on two
// devices, or twice, upserts the same cards instead of duplicating them.
export const GRAMMAR_TOPICS = [
  { id: 'verbs',        deck: 'kielioppi-verbit',       name: '🧩 Epäsäännölliset verbit', color: '#EC4899',
    desc: 'Past simple & participle' },
  { id: 'prepositions', deck: 'kielioppi-prepositiot',  name: '🧩 Prepositiot',            color: '#14B8A6',
    desc: 'Täydennä prepositio' },
  { id: 'agreement',    deck: 'kielioppi-kongruenssi',  name: '🧩 Kongruenssi',            color: '#F97316',
    desc: 'Valitse verbin muoto' },
];

export function topicDeck(topic) {
  return { id: topic.deck, name: topic.name, color: topic.color, lang: 'en', smart: true, grammar: true };
}

function exerciseCard(topic, front, back, explain) {
  let h = 0;
  for (const ch of topic.id + front) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { ...newCard(front, back, explain || null, topic.deck), id: `g-${topic.id}-${h.toString(36)}` };
}

export function topicCards(topic) {
  return GRAMMAR_DRILLS[topic.id].map(x => {
    if (topic.id === 'verbs') {
      return exerciseCard(topic, `${x.infinitive} — past simple ${BLANK}, past participle ${BLANK}`,
                          `${x.pastSimple} | ${x.pastParticiple}`, null);
    }
    const front = x.options ? `${x.sentence} [${x.options.join(' | ')}]` : x.sentence;
    return exerciseCard(topic, front, x.answer, x.explain);
  });
}

// What to say aloud after answering: the sentence, or for a verb "go, went, gone"
export function grammarSpeech(card) {
  if (card.front.includes(' — ')) {
    return [card.front.split(' — ')[0].trim(), ...parseGrammar(card).answers.map(a => a[0])].join(', ');
  }
  return filledSentence(card);
}
