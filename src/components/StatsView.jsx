import { useEffect, useState } from 'react';
import { StatCard } from './StatCard.jsx';
import { ACHIEVEMENTS_DEF, TIER_COLORS, computeAchieveValues, dateStr, dayKey, getStreak, loadAchievements, loadHistory, longestStreak, maxAchievements, saveHistory, totalAchievements } from '../lib/progress.js';
import { EF_FLOOR_MARK, LEECH_THRESHOLD, isDueReview, isLeech } from '../lib/srs.js';
import { dbLoadReviewStats } from '../lib/sync.js';

// ── Heatmap ───────────────────────────────────────────────────────────────────

export function Heatmap({ history }) {
  const days = [];
  const today = new Date();
  for (let i = 29; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(d.getDate() - i);
    const key  = dayKey(d);
    const data = history[key] || { reviewed: 0, correct: 0 };
    days.push({ key, day: d.getDate(), month: d.getMonth() + 1, ...data });
  }
  function cellColor(n) {
    if (n === 0) return 'bg-gray-700/60 border border-gray-700';
    if (n < 5)   return 'bg-amber-900/80';
    if (n < 15)  return 'bg-amber-600';
    return 'bg-amber-400';
  }
  return (
    <div>
      <div className="grid gap-1.5" style={{ gridTemplateColumns: 'repeat(10, 1fr)' }}>
        {days.map(d => (
          <div key={d.key} className={`${cellColor(d.reviewed)} rounded aspect-square`}
            title={`${d.day}.${d.month}.: ${d.reviewed} korttia${d.reviewed > 0 ? ` · ${Math.round(d.correct / d.reviewed * 100)}% oikein` : ''}`} />
        ))}
      </div>
      <div className="flex items-center gap-1.5 mt-3 text-xs text-gray-600">
        <span>Vähemmän</span>
        {['bg-gray-700/60 border border-gray-700','bg-amber-900/80','bg-amber-600','bg-amber-400'].map((c,i) => (
          <div key={i} className={`w-3 h-3 rounded ${c}`} />
        ))}
        <span>Enemmän</span>
      </div>
    </div>
  );
}

// ── Stats ─────────────────────────────────────────────────────────────────────

export function StatsView({ cards, decks }) {
  const [history, setHistory] = useState(loadHistory);
  const [retention, setRetention] = useState(null);

  useEffect(() => {
    dbLoadReviewStats().then(st => {
      if (!st) return;
      setHistory(st.history); saveHistory(st.history); setRetention(st.retention);
    });
  }, []);

  const total    = cards.length;
  const mastered = cards.filter(c => c.repetitions >= 3).length;
  const learning = cards.filter(c => c.repetitions > 0 && c.repetitions < 3).length;
  const newCards = cards.filter(c => c.repetitions === 0).length;
  const due      = cards.filter(isDueReview).length;
  const avgEF    = total > 0 ? (cards.reduce((s, c) => s + c.easeFactor, 0) / total).toFixed(2) : '–';
  const streak   = getStreak(history);
  const todayKey = dateStr(0);
  const today    = history[todayKey] || { reviewed: 0, correct: 0 };
  const todayPct = today.reviewed > 0 ? Math.round(today.correct / today.reviewed * 100) + '%' : '–';
  const allTimeReviewed = Object.values(history).reduce((s,d)=>s+(d.reviewed||0),0);

  // Ease-hell watch: how many cards are pinned near the 1.3 floor. Before the
  // EF fix this only ever grew; it should now stay flat or shrink.
  const atFloor = cards.filter(c => c.easeFactor <= EF_FLOOR_MARK).length;
  const leeches = cards.filter(isLeech);
  const pct = (ok, n) => n > 0 ? Math.round(ok / n * 100) : null;
  const maturePct = retention ? pct(retention.matureOk, retention.mature) : null;
  const youngPct  = retention ? pct(retention.youngOk,  retention.young)  : null;
  // 85-90% is the target band; outside it the schedule needs adjusting.
  const matureTone = maturePct == null ? 'text-gray-500'
    : maturePct >= 85 && maturePct <= 92 ? 'text-green-400'
    : maturePct < 85 ? 'text-red-400' : 'text-amber-400';

  return (
    <div className="max-w-3xl mx-auto px-4 py-8">
      <h2 className="text-xl font-bold text-amber-400 mb-6">Tilastot</h2>

      {/* Memory health — the numbers that say whether the schedule is working */}
      <div className="bg-gray-800 rounded-xl p-5 mb-4 border border-gray-700">
        <div className="flex items-baseline justify-between mb-4">
          <h3 className="text-white font-semibold">Muistin terveys</h3>
          <span className="text-gray-600 text-xs">
            {retention ? `${retention.logged} kirjattua kertausta` : 'ladataan…'}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-4">
          <div>
            <div className={`text-3xl font-bold ${matureTone}`}>{maturePct != null ? maturePct + '%' : '–'}</div>
            <div className="text-gray-400 text-sm mt-1">Kypsät kortit</div>
            <div className="text-gray-600 text-xs">
              {retention && retention.mature > 0 ? `${retention.mature} kertausta · väli yli 21 pv` : 'ei vielä dataa'}
            </div>
          </div>
          <div>
            <div className="text-3xl font-bold text-white">{youngPct != null ? youngPct + '%' : '–'}</div>
            <div className="text-gray-400 text-sm mt-1">Nuoret kortit</div>
            <div className="text-gray-600 text-xs">
              {retention && retention.young > 0 ? `${retention.young} kertausta · väli alle 21 pv` : 'ei vielä dataa'}
            </div>
          </div>
          <div>
            <div className={`text-3xl font-bold ${atFloor > 0 ? 'text-amber-400' : 'text-green-400'}`}>{atFloor}</div>
            <div className="text-gray-400 text-sm mt-1">Kerroin pohjassa</div>
            <div className="text-gray-600 text-xs">helppouskerroin ≤ {EF_FLOOR_MARK}</div>
          </div>
        </div>
        {maturePct != null ? (
          <div className="mt-5 pt-4 border-t border-gray-700">
            <div className="relative h-2 bg-gray-700 rounded-full">
              <div className="absolute inset-y-0 bg-green-500/40 rounded-full" style={{ left: '85%', width: '7%' }} />
              <div className="absolute -top-1 w-1 h-4 bg-white rounded" style={{ left: `calc(${Math.min(100, maturePct)}% - 2px)` }} />
            </div>
            <div className="flex justify-between text-xs text-gray-600 mt-1.5">
              <span>0 %</span><span className="text-green-500">tavoite 85–92 %</span><span>100 %</span>
            </div>
            <p className="text-xs mt-2.5 text-gray-500">
              {maturePct < 85 ? 'Kertausvälit ovat liian pitkiä — ehdit unohtaa ennen kertausta.'
               : maturePct > 92 ? 'Kertaat useammin kuin olisi tarpeen — välit voisivat olla pidempiä.'
               : 'Kertausvälit ovat kohdallaan.'}
            </p>
          </div>
        ) : (
          <p className="text-gray-600 text-xs mt-4 pt-4 border-t border-gray-700">
            Kypsiä kertauksia ei ole vielä kertynyt. Luku ilmestyy kun ensimmäiset kortit
            ylittävät 21 päivän välin.
          </p>
        )}
      </div>

      {/* Leeches — repeated failure means the card is wrong, not the memory */}
      {leeches.length > 0 && (
        <div className="mb-4 bg-red-500/10 border border-red-500/30 rounded-xl p-5">
          <p className="text-red-300 font-semibold">🩹 {leeches.length} ongelmakorttia</p>
          <p className="text-gray-400 text-sm mt-1">
            Nämä ovat menneet väärin vähintään {LEECH_THRESHOLD} kertaa. Toistuva epäonnistuminen
            kertoo yleensä liian vaikeasta kortista, ei huonosta muistista — jaa kortti kahteen
            tai kirjoita se selkeämmin.
          </p>
          <div className="flex flex-wrap gap-1.5 mt-3">
            {leeches.slice(0, 8).map(c => (
              <span key={c.id} className="text-xs bg-red-500/15 text-red-300 rounded px-2 py-1">
                {c.front.split(' — ')[0]} · {c.lapses}×
              </span>
            ))}
            {leeches.length > 8 && (
              <span className="text-xs text-gray-500 px-2 py-1">+{leeches.length - 8} muuta</span>
            )}
          </div>
        </div>
      )}
      <div className="grid grid-cols-2 gap-4 mb-4">
        <StatCard label="Kortteja yhteensä" value={total} />
        <StatCard label="Kerrattavana nyt"  value={due} accent />
        <StatCard label="Uusi"              value={newCards} />
        <StatCard label="Oppiminen"         value={learning} />
        <StatCard label="Hallittu"          value={mastered} />
        <div className="bg-gray-800 rounded-xl p-5">
          <div className="text-3xl font-bold text-white">{avgEF}</div>
          <div className="text-gray-400 text-sm mt-1">Keskim. helppouskerroin</div>
        </div>
        <StatCard label="Kertauksia yhteensä" value={allTimeReviewed}
          hint={Object.keys(history).length ? `lokista, ${Object.keys(history).sort()[0].split('-').reverse().slice(0,2).join('.')}. alkaen` : null} />
        <StatCard label="Pisin putki" value={longestStreak(history)} />
      </div>
      <div className="grid grid-cols-3 gap-4 mb-4">
        <div className="bg-gray-800 rounded-xl p-5">
          <div className="text-2xl font-bold text-amber-400">🔥 {streak}</div>
          <div className="text-gray-400 text-sm mt-1">Päivän putki</div>
        </div>
        <div className="bg-gray-800 rounded-xl p-5">
          <div className="text-3xl font-bold text-white">{today.reviewed}</div>
          <div className="text-gray-400 text-sm mt-1">Tänään kerrattu</div>
        </div>
        <div className="bg-gray-800 rounded-xl p-5">
          <div className="text-3xl font-bold text-white">{todayPct}</div>
          <div className="text-gray-400 text-sm mt-1">Oikein tänään</div>
        </div>
      </div>
      {total > 0 && (
        <div className="mb-4 bg-gray-800 rounded-xl p-5">
          <p className="text-gray-400 text-sm mb-3">Jakautuminen</p>
          <div className="flex rounded-full overflow-hidden h-4 gap-0.5">
            {newCards  > 0 && <div className="bg-blue-500"  style={{ width: `${(newCards /total)*100}%` }} title={`Uusi: ${newCards}`} />}
            {learning  > 0 && <div className="bg-amber-500" style={{ width: `${(learning /total)*100}%` }} title={`Oppiminen: ${learning}`} />}
            {mastered  > 0 && <div className="bg-green-500" style={{ width: `${(mastered /total)*100}%` }} title={`Hallittu: ${mastered}`} />}
          </div>
          <div className="flex gap-4 mt-3 text-xs text-gray-400">
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-500  inline-block" /> Uusi</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-amber-500 inline-block" /> Oppiminen</span>
            <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-500 inline-block" /> Hallittu</span>
          </div>
        </div>
      )}
      <div className="bg-gray-800 rounded-xl p-5">
        <p className="text-gray-400 text-sm mb-4">Aktiivisuus — viimeiset 30 päivää</p>
        <Heatmap history={history} />
      </div>
      <div className="mt-6 bg-gray-800 rounded-xl p-5">
        <p className="text-gray-300 font-medium mb-4">Pakat</p>
        <div className="space-y-3">
          {decks.map(deck=>{
            const dc=cards.filter(c=>c.deck===deck.id);
            if(dc.length===0) return null;
            const mastered=dc.filter(c=>c.repetitions>=3).length;
            const due=dc.filter(isDueReview).length;
            const pct=dc.length>0?Math.round(mastered/dc.length*100):0;
            return (
              <div key={deck.id}>
                <div className="flex justify-between text-xs text-gray-400 mb-1">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full inline-block" style={{backgroundColor:deck.color}}/>
                    {deck.name}
                  </span>
                  <span>{mastered}/{dc.length} hallittu{due>0?` · ${due} erääntynyt`:''}</span>
                </div>
                <div className="w-full bg-gray-700 rounded-full h-2">
                  <div className="h-2 rounded-full transition-all" style={{width:`${pct}%`,backgroundColor:deck.color}}/>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <div className="mt-6 bg-gray-800 rounded-xl p-5">
        <div className="flex justify-between items-center mb-4">
          <p className="text-gray-300 font-medium">Saavutukset</p>
          <span className="text-gray-500 text-sm">
            {totalAchievements(loadAchievements())}/{maxAchievements()}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {ACHIEVEMENTS_DEF.map(a => {
            const achievements = loadAchievements();
            const unlockedTiers = achievements[a.id] || 0;
            const values = computeAchieveValues(cards, history, 0);
            const val = values[a.id] || 0;
            return (
              <div key={a.id} className="bg-gray-900 rounded-xl p-3">
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-xl">{a.icon}</span>
                  <span className="text-white text-sm font-medium">{a.name}</span>
                </div>
                <div className="flex gap-1.5">
                  {a.tiers.map((t,i) => {
                    const unlocked = i < unlockedTiers;
                    const pct = Math.min(100, Math.round(val/t.goal*100));
                    return (
                      <div key={i} className="flex-1">
                        <div className={`rounded-lg p-2 border text-center text-xs ${unlocked?'border-0':'border-gray-700 opacity-50'}`}
                          style={unlocked?{borderColor:TIER_COLORS[i],backgroundColor:TIER_COLORS[i]+'22'}:{}}
                          title={`${t.lbl}: ${unlocked?'✓ Saavutettu':`${val}/${t.goal}`}`}>
                          <div style={unlocked?{color:TIER_COLORS[i]}:{}} className="font-bold text-base">
                            {unlocked?'✓':'🔒'}
                          </div>
                          <div className="text-gray-500 mt-0.5" style={unlocked?{color:TIER_COLORS[i]+'cc'}:{}}>
                            {['B','S','G'][i]}
                          </div>
                        </div>
                        {!unlocked && (
                          <div className="w-full bg-gray-700 rounded-full h-1 mt-1">
                            <div className="h-1 rounded-full bg-amber-500/60" style={{width:`${pct}%`}} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
