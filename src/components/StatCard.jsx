export function StatCard({ label, value, accent, hint }) {
  return (
    <div className={`rounded-xl p-5 ${accent ? 'bg-amber-500/10 border border-amber-500/30' : 'bg-gray-800'}`}>
      <div className={`text-3xl font-bold ${accent ? 'text-amber-400' : 'text-white'}`}>{value}</div>
      <div className="text-gray-400 text-sm mt-1">{label}</div>
      {hint && <div className="text-gray-600 text-xs mt-0.5">{hint}</div>}
    </div>
  );
}
