import { getXpProgress, loadXP } from '../lib/progress.js';

// ── Session Summary ───────────────────────────────────────────────────────────

export function SessionSummaryView({ sessionCards, sessionXP, plan, streak, onDone, onCram, cramCount, isCram }) {
  const todayCount = plan.today.reviewed;
  const xp = loadXP();
  const prog = getXpProgress(xp);
  const pct = plan.done ? 100 : Math.round(todayCount / Math.max(1, todayCount + plan.remaining) * 100);

  const msgs = ['Hienoa työtä! 💪','Jatka samaan malliin! 🚀','Olet oppimiskoneessa! 🔥','Loistava suoritus! ⭐','Edistyt hienosti! 📈'];
  const msg = msgs[Math.floor(Math.random()*msgs.length)];

  return (
    <div className="max-w-3xl mx-auto px-4 py-12">
      <div className="bg-gray-800 rounded-2xl p-8 border border-gray-700 text-center space-y-6">
        <div className="text-5xl mb-2">🎉</div>
        <h2 className="text-2xl font-bold text-amber-400">Sessio valmis!</h2>
        <p className="text-gray-400">{msg}</p>
        <div className="grid grid-cols-3 gap-4 my-4">
          <div className="bg-gray-900 rounded-xl p-4">
            <div className="text-2xl font-bold text-white">{sessionCards}</div>
            <div className="text-gray-500 text-xs mt-1">Korttia kerrattu</div>
          </div>
          <div className="bg-gray-900 rounded-xl p-4">
            <div className="text-2xl font-bold text-amber-400">+{sessionXP}</div>
            <div className="text-gray-500 text-xs mt-1">XP ansaittu</div>
          </div>
          <div className="bg-gray-900 rounded-xl p-4">
            <div className="text-2xl font-bold text-orange-400">🔥 {streak}</div>
            <div className="text-gray-500 text-xs mt-1">Päivän putki</div>
          </div>
        </div>
        <div>
          <div className="flex justify-between text-xs text-gray-400 mb-1">
            <span>{plan.done
              ? `✅ Päivän tavoite tehty · ${todayCount} kertausta`
              : `Tänään ${todayCount} tehty · jäljellä ${plan.dueReviews} kerrattavaa + ${plan.newLeft} uutta`}</span>
            <span>{pct}%</span>
          </div>
          <div className="w-full bg-gray-700 rounded-full h-3">
            <div className={`h-3 rounded-full transition-all ${plan.done?'bg-green-500':'bg-amber-500'}`}
              style={{width:`${pct}%`}} />
          </div>
        </div>
        <div>
          <div className="flex justify-between text-xs text-gray-400 mb-1">
            <span>{prog.name} — Taso {prog.level}</span>
            <span>{prog.xpInLevel}/{prog.xpNeeded} XP</span>
          </div>
          <div className="w-full bg-gray-700 rounded-full h-2">
            <div className="h-2 rounded-full bg-purple-500 transition-all"
              style={{width:`${Math.round(prog.xpInLevel/prog.xpNeeded*100)}%`}} />
          </div>
        </div>
        <button onClick={onDone} className="w-full py-3 bg-amber-500 hover:bg-amber-400 text-gray-900 font-bold rounded-xl transition-colors text-lg">
          Jatka →
        </button>
        {onCram && cramCount > 0 && (
          <div>
            <button onClick={onCram} className="w-full py-3 bg-gray-700 hover:bg-gray-600 border border-gray-600 text-white font-medium rounded-xl transition-colors">
              {isCram ? '🔁 Koko pakka uudelleen' : '🎯 Kertaa silti koko pakka'} ({cramCount} korttia)
            </button>
            <p className="text-gray-500 text-xs mt-2">Ei muuta kertausaikataulua.</p>
          </div>
        )}
      </div>
    </div>
  );
}
