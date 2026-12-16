import { MATURITY_NAMES } from '../labels'

export function MaturityBadge({ level, compact = false }: { level: number; compact?: boolean }) {
  const dots = [0, 1, 2, 3].map((i) => (
    <span
      key={i}
      className={`inline-block h-1.5 w-1.5 rounded-full ${i < level ? 'bg-emerald-400' : 'bg-slate-600'}`}
    />
  ))
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
        level === 4
          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
          : level === 3
            ? 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300'
            : 'border-slate-600 bg-slate-800 text-slate-300'
      }`}
    >
      Maturidade {level}/4{compact ? '' : ` · ${MATURITY_NAMES[level]}`}
      <span className="flex gap-0.5">{dots}</span>
    </span>
  )
}
