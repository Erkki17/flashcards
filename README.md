# Flashcards

Spaced-repetition vocabulary cards (React + Vite, Supabase for sync), served at
https://erkki17.github.io/flashcards/ and installable as an app (PWA).

```bash
npm install
npm run dev        # http://localhost:5173/flashcards/ against the real Supabase project
npm run dev:fake   # same app against an in-memory backend — no account, no real data
npm test           # unit and component tests (Vitest)
npm run build      # production build into dist/
npm run deploy     # tests, build, and publish dist/ to the gh-pages branch
```

GitHub Pages serves the `gh-pages` branch (Settings → Pages → Deploy from a
branch → `gh-pages` / root), so pushing `main` alone does not change the site:
run `npm run deploy` after it.

- `src/lib/` — scheduling (`srs.js`), answer checking, decks, day totals and
  streaks, localStorage, and everything that talks to Supabase (`sync.js`).
- `src/components/` — one file per screen.
- `dev/fake-supabase.js` — the in-memory backend used by `dev:fake` and the tests.
- `docs/migrations.sql` — the database schema changes, run by hand in Supabase.
