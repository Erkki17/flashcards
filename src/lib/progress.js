// Day totals, streaks, XP levels and achievements.
export const HISTORY_KEY   = 'flashcards_history';

export const XP_KEY      = 'flashcards_xp_v1';
export const ACHIEVE_KEY = 'flashcards_achieve_v1';

export const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100];
export const XP_BY_Q = { 1: 1, 2: 2, 4: 3 };
export const LEVELS = [
  { min:0,    name:'Aloittelija'    },
  { min:100,  name:'Harjoittelija' },
  { min:250,  name:'Kehittyjä'     },
  { min:500,  name:'Taitaja'       },
  { min:850,  name:'Edistynyt'     },
  { min:1300, name:'Osaaja'        },
  { min:1850, name:'Asiantuntija'  },
  { min:2500, name:'Ammattilainen' },
  { min:3300, name:'Ekspertti'     },
  { min:4300, name:'Mestari'       },
];
export const TIER_COLORS = ['#CD7F32','#C0C0C0','#FFD700'];
export const ACHIEVEMENTS_DEF = [
  { id:'cards_reviewed', icon:'🃏', name:'Kortinkerääjä', tiers:[{goal:50,lbl:'50 korttia'},{goal:500,lbl:'500 korttia'},{goal:2000,lbl:'2000 korttia'}]},
  { id:'streak',         icon:'🔥', name:'Putken pitäjä', tiers:[{goal:7,lbl:'7 päivää'},{goal:30,lbl:'30 päivää'},{goal:100,lbl:'100 päivää'}]},
  { id:'finance',        icon:'🎓', name:'Rahoittaja',    tiers:[{goal:10,lbl:'10 sanaa'},{goal:25,lbl:'25 sanaa'},{goal:50,lbl:'50 sanaa'}]},
  { id:'session',        icon:'⚡', name:'Nopea oppija',  tiers:[{goal:30,lbl:'30 sessiossa'},{goal:75,lbl:'75 sessiossa'},{goal:150,lbl:'150 sessiossa'}]},
  { id:'created',        icon:'📚', name:'Sanaseppä',     tiers:[{goal:25,lbl:'25 luotu'},{goal:100,lbl:'100 luotu'},{goal:250,lbl:'250 luotu'}]},
  { id:'stage2',         icon:'🧠', name:'Mestarioppija', tiers:[{goal:10,lbl:'10 sanaa'},{goal:50,lbl:'50 sanaa'},{goal:150,lbl:'150 sanaa'}]},
  { id:'level',          icon:'🏆', name:'Ekspertti',     tiers:[{goal:5,lbl:'Taso 5'},{goal:8,lbl:'Taso 8'},{goal:10,lbl:'Taso 10'}]},
];

export function loadHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '{}'); } catch { return {}; }
}
export function saveHistory(h) { localStorage.setItem(HISTORY_KEY, JSON.stringify(h)); }
// This device's running count for today. The review log is the real record:
// each sync replaces these numbers with totals computed from it.
export function recordStudy(wasCorrect, wasNew, sign = 1) {
  const key = dateStr(0);
  const h = loadHistory();
  const d = h[key] || { reviewed: 0, correct: 0, newCards: 0 };
  d.reviewed = Math.max(0, d.reviewed + sign);
  if (wasCorrect) d.correct = Math.max(0, d.correct + sign);
  if (wasNew) d.newCards = Math.max(0, (d.newCards || 0) + sign);
  h[key] = d;
  saveHistory(h);
}
// Consecutive days with at least one review, counting today only once it has
// one. Computed from the history, which comes from the review log, so every
// device shows the same streak.
export function getStreak(history) {
  const start = (history[dateStr(0)]?.reviewed > 0) ? 0 : 1;
  let streak = 0;
  for (let i = start; i < 3650; i++) {
    if (history[dateStr(-i)]?.reviewed > 0) streak++;
    else break;
  }
  return streak;
}
export function longestStreak(history) {
  const days = Object.keys(history).filter(k => history[k].reviewed > 0).sort();
  let best = 0, run = 0, prev = null;
  for (const k of days) {
    const d = new Date(k + 'T12:00:00');
    run = prev && Math.round((d - prev) / 86400000) === 1 ? run + 1 : 1;
    best = Math.max(best, run); prev = d;
  }
  return best;
}

// XP helpers
export function loadXP() { return parseInt(localStorage.getItem(XP_KEY)||'0',10); }
export function saveXP(xp) { localStorage.setItem(XP_KEY, String(xp)); }
export function getLevelIdx(xp) {
  for (let i=LEVELS.length-1;i>=0;i--) if(xp>=LEVELS[i].min) return i;
  return 0;
}
export function getXpProgress(xp) {
  const i=getLevelIdx(xp), cur=LEVELS[i].min;
  const next=i<LEVELS.length-1?LEVELS[i+1].min:cur+1000;
  return {levelIdx:i,level:i+1,name:LEVELS[i].name,xpInLevel:xp-cur,xpNeeded:next-cur,nextName:LEVELS[i+1]?.name};
}

// Local calendar day, YYYY-MM-DD. toISOString() gives the UTC day, which put
// reviews done between midnight and 2–3 am Finnish time on the previous day.
export function dayKey(d = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function dateStr(offsetDays = 0) {
  const d = new Date(); d.setDate(d.getDate() + offsetDays); return dayKey(d);
}

// Achievement helpers
export function loadAchievements() {
  try { return JSON.parse(localStorage.getItem(ACHIEVE_KEY)||'null')||{}; }
  catch { return {}; }
}
export function saveAchievements(a) { localStorage.setItem(ACHIEVE_KEY, JSON.stringify(a)); }
export function computeAchieveValues(cards,history,sessionCards) {
  const totalReviewed=Object.values(history).reduce((s,d)=>s+(d.reviewed||0),0);
  const financeMastered=cards.filter(c=>c.deck==='rahoitus'&&c.repetitions>=3).length;
  const stage2=cards.filter(c=>(c.stage||1)>=2).length;
  const level=getLevelIdx(loadXP())+1;
  return {
    cards_reviewed: totalReviewed,
    streak: getStreak(history),
    finance: financeMastered,
    session: sessionCards,
    created: cards.length,
    stage2,
    level,
  };
}
// Returns array of newly unlocked tier indices per achievement id, e.g. {cards_reviewed:1}
export function checkNewAchievements(values, prevAchievements) {
  const newUnlocks={};
  ACHIEVEMENTS_DEF.forEach(a=>{
    const val=values[a.id]||0;
    const prevTier=prevAchievements[a.id]||0;
    let newTier=prevTier;
    a.tiers.forEach((t,i)=>{ if(val>=t.goal && i+1>newTier) newTier=i+1; });
    if(newTier>prevTier) newUnlocks[a.id]=newTier;
  });
  return newUnlocks;
}
export function totalAchievements(achievements) {
  return ACHIEVEMENTS_DEF.reduce((s,a)=>s+(achievements[a.id]||0),0);
}
export function maxAchievements() { return ACHIEVEMENTS_DEF.length*3; }
