import { useEffect, useRef } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

// The service worker keeps the app working offline. A new version is fetched in
// the background and offered here; it takes over only when the user taps it.
export function UpdatePrompt() {
  const regRef = useRef(null);
  const { needRefresh: [needRefresh, setNeedRefresh], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, reg) { regRef.current = reg; },
  });

  // An installed app can stay open for days: look for a new version whenever
  // it comes back to the foreground, and hourly while it stays open.
  useEffect(() => {
    const check = () => { if (navigator.onLine) regRef.current?.update().catch(() => {}); };
    const onVisible = () => { if (document.visibilityState === 'visible') check(); };
    document.addEventListener('visibilitychange', onVisible);
    const timer = setInterval(check, 60 * 60 * 1000);
    return () => { document.removeEventListener('visibilitychange', onVisible); clearInterval(timer); };
  }, []);

  if (!needRefresh) return null;
  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-sm
                    bg-gray-800 border border-amber-500/40 rounded-xl shadow-lg px-4 py-3
                    flex items-center gap-3 text-sm">
      <span className="text-gray-200 flex-1">✨ Uusi versio saatavilla</span>
      <button onClick={() => updateServiceWorker(true)}
        className="bg-amber-500 hover:bg-amber-400 text-gray-900 font-semibold rounded-lg px-3 py-1.5">
        Päivitä
      </button>
      <button onClick={() => setNeedRefresh(false)} aria-label="Myöhemmin"
        className="text-gray-500 hover:text-gray-300 px-1">✕</button>
    </div>
  );
}
