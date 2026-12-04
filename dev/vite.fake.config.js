// `npm run dev:fake` — the app against an in-memory backend (dev/fake-supabase.js).
import { fileURLToPath } from 'node:url';
import { defineConfig, mergeConfig } from 'vite';
import base from '../vite.config.js';

const real = fileURLToPath(new URL('../src/lib/supabase.js', import.meta.url));
const fake = fileURLToPath(new URL('./fake-supabase.js', import.meta.url));

export default mergeConfig(base, defineConfig({
  plugins: [{
    name: 'fake-supabase',
    enforce: 'pre',
    async resolveId(source, importer, opts) {
      if (!source.endsWith('supabase.js') || importer === fake) return null;
      const r = await this.resolve(source, importer, { ...opts, skipSelf: true });
      return r && r.id === real ? fake : null;
    },
  }],
}));
