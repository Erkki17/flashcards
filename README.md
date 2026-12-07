# Flashcards

Spaced-repetition vocabulary cards (React + Vite, Supabase for sync), served at
https://erkki17.github.io/flashcards/ and installable as an app (PWA).

```bash
npm install
npm run dev        # http://localhost:5173/flashcards/ against the real Supabase project
npm run dev:fake   # same app against an in-memory backend — no account, no real data
npm test           # unit and component tests (Vitest)
npm run build      # production build into dist/
```

A push to `main` runs the tests, builds and deploys to GitHub Pages
(`.github/workflows/deploy.yml`; Settings → Pages → Source: GitHub Actions).

- `src/lib/` — scheduling (`srs.js`), answer checking, decks, day totals and
  streaks, localStorage, and everything that talks to Supabase (`sync.js`).
- `src/components/` — one file per screen.
- `dev/fake-supabase.js` — the in-memory backend used by `dev:fake` and the tests.
- `docs/migrations.sql` — the database schema changes, run by hand in Supabase.
