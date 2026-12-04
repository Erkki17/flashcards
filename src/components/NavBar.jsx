import { sb } from '../lib/supabase.js';

// ── Nav ───────────────────────────────────────────────────────────────────────

export function NavBar({ view, setView, dueCount, email, syncing, onSync }) {
  const tabs = [
    { id: 'home',    label: 'Koti' },
    { id: 'study',   label: `Kertaa${dueCount > 0 ? ` (${dueCount})` : ''}` },
    { id: 'add',     label: 'Lisää kortti' },
    { id: 'import',  label: 'Tuo kortit' },
    { id: 'manage',  label: 'Kortit' },
    { id: 'decks',   label: 'Pakat' },
    { id: 'stats',   label: 'Tilastot' },
    { id: 'grammar', label: 'Kielioppi' },
  ];
  return (
    <nav className="bg-gray-900 border-b border-gray-700 sticky top-0 z-10">
      <div className="max-w-3xl mx-auto px-4 flex items-center gap-1 overflow-x-auto py-2">
        {tabs.map(t => (
          <button key={t.id} onClick={() => setView(t.id)}
            className={`px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
              view === t.id ? 'bg-amber-500 text-gray-900' : 'text-gray-400 hover:text-gray-100 hover:bg-gray-800'
            }`}>
            {t.label}
          </button>
        ))}
        <div className="ml-auto flex items-center gap-2 shrink-0 pl-2">
          {syncing
            ? <span className="text-amber-500 text-xs animate-pulse">↑↓</span>
            : <button onClick={onSync} title="Synkronoi pilven kanssa"
                className="text-amber-500/70 hover:text-amber-400 text-sm px-1 transition-colors">↻</button>
          }
          <span className="text-gray-600 text-xs hidden md:block truncate max-w-[140px]">{email}</span>
          <button onClick={() => sb.auth.signOut()}
            className="text-xs text-gray-500 hover:text-red-400 px-2 py-1.5 rounded-lg hover:bg-gray-800 transition-colors whitespace-nowrap">
            Kirjaudu ulos
          </button>
        </div>
      </div>
    </nav>
  );
}
