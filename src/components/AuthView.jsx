import { useState } from 'react';
import { sb } from '../lib/supabase.js';

// ── Auth view ─────────────────────────────────────────────────────────────────

export function AuthView() {
  const [mode,     setMode]     = useState('signin');
  const [email,    setEmail]    = useState('');
  const [password, setPassword] = useState('');
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState('');
  const [message,  setMessage]  = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setLoading(true); setError(''); setMessage('');
    if (mode === 'signup') {
      const { error } = await sb.auth.signUp({ email, password });
      if (error) setError(error.message);
      else setMessage('Tarkista sähköpostisi ja vahvista tili ennen kirjautumista.');
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) setError('Väärä sähköposti tai salasana.');
    }
    setLoading(false);
  }

  function switchMode(m) { setMode(m); setError(''); setMessage(''); }

  return (
    <div className="min-h-screen bg-gray-900 flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="text-center mb-8">
          <h1 className="text-4xl font-bold text-amber-400">Flashcards</h1>
          <p className="text-gray-400 mt-2 text-sm">Kirjaudu sisään synkronoidaksesi kortit laitteiden välillä</p>
        </div>
        <div className="bg-gray-800 rounded-2xl p-8 border border-gray-700">
          <h2 className="text-lg font-semibold text-white mb-6">
            {mode === 'signin' ? 'Kirjaudu sisään' : 'Luo tili'}
          </h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-gray-400 text-sm mb-1.5">Sähköposti</label>
              <input type="email" value={email} onChange={e => setEmail(e.target.value)}
                className="w-full bg-gray-900 border border-gray-700 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-amber-500 transition-colors"
                placeholder="sinä@esimerkki.fi" required autoFocus />
            </div>
            <div>
              <label className="block text-gray-400 text-sm mb-1.5">Salasana</label>
              <input type="password" value={password} onChange={e => setPassword(e.target.value)}
                className="w-full bg-gray-900 border border-gray-700 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-amber-500 transition-colors"
                placeholder="••••••••" required minLength={6} />
            </div>
            {error   && <p className="text-red-400 text-sm">{error}</p>}
            {message && <p className="text-green-400 text-sm">{message}</p>}
            <button type="submit" disabled={loading}
              className="w-full py-3 bg-amber-500 hover:bg-amber-400 disabled:bg-gray-700 disabled:text-gray-500 text-gray-900 font-bold rounded-xl transition-colors">
              {loading ? 'Odota…' : mode === 'signin' ? 'Kirjaudu sisään' : 'Luo tili'}
            </button>
          </form>
          <div className="mt-5 text-center text-sm text-gray-400">
            {mode === 'signin' ? (
              <span>Ei tiliä? <button onClick={() => switchMode('signup')} className="text-amber-400 hover:underline">Luo tili</button></span>
            ) : (
              <span>Jo tili? <button onClick={() => switchMode('signin')} className="text-amber-400 hover:underline">Kirjaudu</button></span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
