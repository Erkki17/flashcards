import { useEffect, useRef, useState } from 'react';
import { RatingButtons } from './StudyView.jsx';
import { gradeGrammar, grammarSpeech, parseGrammar } from '../lib/grammar.js';
import { speak } from '../lib/speech.js';

// One grammar card in a study session: fill the blank(s) in the sentence, or
// pick a form. Grading is exact; the explanation shows after answering and the
// learner rates as with any card, so the schedule follows how it went.
export function GrammarExercise({ card, phase, onAnswered, onRate, cram, lang }) {
  const g = parseGrammar(card);
  const [inputs, setInputs] = useState(() => g.answers.map(() => ''));
  const [result, setResult] = useState(null);
  const firstRef = useRef(null);

  // Fresh inputs each time the card is asked (also when it comes straight back)
  useEffect(() => {
    if (phase !== 'question') return;
    setInputs(g.answers.map(() => '')); setResult(null);
    setTimeout(() => firstRef.current?.focus(), 30);
  }, [card.id, phase]);

  function check(values) {
    const r = gradeGrammar(card, values);
    setInputs(values); setResult(r); onAnswered(r.correct);
  }

  // Choice cards: 1 / 2 / 3 pick an option from the keyboard
  useEffect(() => {
    if (!g.options || phase !== 'question') return;
    function onKey(e) {
      const i = Number(e.key) - 1;
      if (i >= 0 && i < g.options.length) { e.preventDefault(); check([g.options[i]]); }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [card.id, phase]);

  const answered = phase === 'answered' && result;
  const blankWidth = `${Math.max(5, ...g.answers.flat().map(a => a.length)) + 2}ch`;

  const sentence = (
    <p className="text-xl text-white leading-loose text-center">
      {g.parts.map((part, i) => (
        <span key={i}>
          {part}
          {i < g.answers.length && (answered ? (
            <span className="mx-1 font-bold">
              {result.perBlank[i]
                ? <span className="text-green-400">{inputs[i].trim()}</span>
                : <>
                    {inputs[i].trim() && <span className="text-red-400 line-through mr-1.5">{inputs[i].trim()}</span>}
                    <span className="text-amber-300">{g.answers[i][0]}</span>
                  </>}
            </span>
          ) : g.options ? (
            <span className="inline-block border-b-2 border-amber-500 w-14 mx-1 align-bottom" />
          ) : (
            <input ref={i === 0 ? firstRef : null} value={inputs[i]} aria-label={`Aukko ${i + 1}`}
              onChange={e => setInputs(v => v.map((x, j) => j === i ? e.target.value : x))}
              style={{ width: blankWidth }}
              className="mx-1 bg-gray-900 border-b-2 border-amber-500 rounded-t px-1.5 py-0.5 text-amber-200 text-center focus:outline-none focus:bg-gray-950"
              autoComplete="off" autoCapitalize="off" spellCheck="false" />
          ))}
        </span>
      ))}
    </p>
  );

  return (
    <div className="space-y-4">
      <form onSubmit={e => { e.preventDefault(); if (inputs.every(v => v.trim())) check(inputs); }}
        className="bg-gray-800 rounded-2xl p-8 border border-gray-700 min-h-[150px] flex flex-col items-center justify-center gap-3">
        <p className="text-gray-500 text-xs uppercase tracking-wider">
          {g.options ? 'Valitse oikea muoto' : g.answers.length > 1 ? 'Täydennä muodot' : 'Täydennä'}
        </p>
        {sentence}
        {answered && (
          <button type="button" onClick={() => speak(grammarSpeech(card), lang)}
            className="text-gray-500 hover:text-amber-400 text-xl transition-colors" title="Kuuntele">🔊</button>
        )}
        {/* Enter submits; the hidden button makes that work with several inputs */}
        {!answered && !g.options && <button type="submit" className="hidden" />}
      </form>

      {!answered ? (
        g.options ? (
          <div className={`grid gap-3 ${g.options.length > 2 ? 'grid-cols-3' : 'grid-cols-2'}`}>
            {g.options.map((opt, i) => (
              <button key={opt} onClick={() => check([opt])}
                className="py-4 bg-gray-700 hover:bg-gray-600 text-white text-lg font-semibold rounded-xl transition-colors flex flex-col items-center">
                {opt}
                <span className="text-xs opacity-30 font-normal">{i + 1}</span>
              </button>
            ))}
          </div>
        ) : (
          <button onClick={() => check(inputs)} disabled={!inputs.every(v => v.trim())}
            className="w-full py-3 bg-amber-500 hover:bg-amber-400 disabled:bg-gray-700 disabled:text-gray-500 text-gray-900 font-bold rounded-xl transition-colors">
            Tarkista
          </button>
        )
      ) : (
        <>
          <div className={`rounded-xl px-5 py-3 border text-center font-semibold ${
            result.correct ? 'bg-green-500/10 border-green-500/40 text-green-300' : 'bg-red-500/10 border-red-500/40 text-red-300'
          }`}>
            {result.correct ? '✓ Oikein!' : '✗ Väärin'}
          </div>
          {g.explain && (
            <p className="bg-gray-800/60 border border-gray-700 rounded-xl px-4 py-3 text-gray-300 text-sm text-center">💡 {g.explain}</p>
          )}
          <RatingButtons onRate={onRate} cram={cram} />
        </>
      )}
    </div>
  );
}
