// Text-to-speech in the deck's language.
import { LANGS } from './decks.js';

// Audio pronunciation
export function speak(text, lang = 'en') {
  if(!window.speechSynthesis || !text) return;
  window.speechSynthesis.cancel();
  const tts = (LANGS[lang] || LANGS.en).tts;
  const utter=new SpeechSynthesisUtterance(text.split(' — ')[0].split('—')[0].trim());
  utter.lang=tts; utter.rate=0.9;
  const voices = window.speechSynthesis.getVoices();
  const voice = voices.find(v => v.lang.replace('_','-') === tts)
             || voices.find(v => v.lang.toLowerCase().startsWith(tts.slice(0,2)));
  if (voice) utter.voice = voice;
  window.speechSynthesis.speak(utter);
}
