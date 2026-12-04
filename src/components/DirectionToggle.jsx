import { saveDirection } from '../lib/storage.js';

// ── Direction toggle ──────────────────────────────────────────────────────────

export function DirectionToggle({ direction, setDirection, code = 'EN' }) {
  const opts = [
    { val: 'auto',  label: 'Auto'   },
    { val: 'en-fi', label: `${code}→FI` },
    { val: 'fi-en', label: `FI→${code}` },
    { val: 'listen', label: '🔊'     },
  ];
  function select(val) { setDirection(val); saveDirection(val); }
  return (
    <div className="flex items-center bg-gray-800 border border-gray-700 rounded-lg overflow-hidden text-xs">
      {opts.map(({ val, label }) => (
        <button key={val} onClick={() => select(val)}
          className={`px-2.5 py-1.5 transition-colors whitespace-nowrap ${
            direction === val ? 'bg-amber-500 text-gray-900 font-semibold' : 'text-gray-400 hover:text-gray-200'
          }`}>
          {label}
        </button>
      ))}
    </div>
  );
}
