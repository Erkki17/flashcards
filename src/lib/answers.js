// Checking typed answers and building cloze sentences.

// Build a fill-in-the-blank from the card's example sentence.
// Returns { sentence, answer } or null when the sentence doesn't contain a
// usable form of the word. `front` may carry verb forms ("rise — rose / risen"),
// so every form is tried; the matched form (e.g. "risen") becomes the answer,
// because that is what actually fills the blank. Suffix is capped at 3 chars so
// "be" can't match "because".
export function makeCloze(example, front) {
  if (!example || !front) return null;
  const forms = front.split(/\s*[—\/]\s*/).map(f => f.trim()).filter(f => f.length >= 2);
  for (const form of forms) {
    const esc = form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re  = new RegExp(`(?<![\\p{L}\\p{N}])(${esc}\\p{L}{0,3})(?![\\p{L}\\p{N}])`, 'iu');
    const m   = example.match(re);
    if (m) {
      return {
        answer:   m[1],
        sentence: example.replace(re, '_'.repeat(Math.max(5, m[1].length))),
      };
    }
  }
  return null;
}

// ── Answer grading ────────────────────────────────────────────────────────────
// Levenshtein distance, short-circuited at 2 — we only ever care about "≤ 1".
export function editDistance(a, b) {
  if (Math.abs(a.length - b.length) > 1) return 2;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => {
    const row = new Array(b.length + 1).fill(0);
    row[0] = i;
    return row;
  });
  for (let j = 0; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[a.length][b.length];
}

export const stripAccents = str => str.normalize('NFD').replace(/[̀-ͯ]/g, '');

// 'exact' | 'accent' | 'typo' | false. Both near-misses count as correct for
// scheduling, but the UI shows the right spelling and asks for a rewrite.
// 'accent' = right letters, missing or wrong diacritics (esta / está, ano / año).
// Without it every short Spanish word typed on a Finnish keyboard failed outright,
// because typo tolerance only starts at five letters.
export function gradeAnswer(input, answerField) {
  const user  = input.trim().toLowerCase();
  const full  = answerField.trim().toLowerCase();
  const short = full.split(' — ')[0].trim();
  if (user === full || user === short) return 'exact';
  const bare = stripAccents(user);
  for (const target of [full, short]) {
    if (bare === stripAccents(target)) return 'accent';
  }
  for (const target of [full, short]) {
    if (target.length >= 5 && editDistance(bare, stripAccents(target)) <= 1) return 'typo';
  }
  return false;
}

export function parseBack(text) {
  const sep = text.indexOf(' — ');
  if (sep === -1) return { main: text, hint: null };
  return { main: text.slice(0, sep), hint: text.slice(sep + 3) };
}
