import type { ReactNode } from 'react'
import { usePlatform } from './context'
import { SITUATION_LABEL, SITUATION_PILL } from './format'
import type { Delta, Situation } from './format'

export function Header({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children?: ReactNode }) {
  return (
    <header className="plataforma-header">
      <div>
        <h1>{title}</h1>
        {subtitle && <p className="plataforma-muted">{subtitle}</p>}
      </div>
      {children && <div className="plataforma-header__actions">{children}</div>}
    </header>
  )
}

export function Stat({ label, value, note, delta }: { label: string; value: ReactNode; note?: ReactNode; delta?: Delta }) {
  return (
    <div className="card plataforma-stat">
      <span className="kpi-label">{label}</span>
      <strong className="kpi-number">{value}</strong>
      {delta && <span className={`plataforma-delta plataforma-delta--${delta.tone}`}>{delta.text}</span>}
      {note && <span className="plataforma-muted">{note}</span>}
    </div>
  )
}

export const SituationPill = ({ situation }: { situation: Situation }) => (
  <span className={`pill ${SITUATION_PILL[situation]}`}>{SITUATION_LABEL[situation]}</span>
)

/** Barras horizontais com o número sempre escrito. */
export function Bars({ items }: { items: { label: string; value: number; text: string }[] }) {
  const max = Math.max(1, ...items.map((item) => item.value))
  return (
    <ul className="plataforma-bars">
      {items.map((item) => (
        <li key={item.label}>
          <span className="plataforma-bars__head">
            <span>{item.label}</span>
            <span className="plataforma-muted">{item.text}</span>
          </span>
          <span className="plataforma-bars__track" aria-hidden="true">
            <span style={{ width: `${(item.value / max) * 100}%` }} />
          </span>
        </li>
      ))}
    </ul>
  )
}

export function LoadState({ error, loading, onRetry }: { error: string; loading: boolean; onRetry: () => void }) {
  if (error) {
    return (
      <p className="plataforma-error" role="alert">
        {error}{' '}
        <button type="button" className="btn btn--outline btn--sm" onClick={onRetry}>Tentar de novo</button>
      </p>
    )
  }
  return loading ? <p className="plataforma-muted" role="status">Carregando...</p> : null
}

export function DemoToggle() {
  const { includeDemo, setIncludeDemo } = usePlatform()
  return (
    <label className="plataforma-check">
      <input type="checkbox" checked={includeDemo} onChange={(e) => setIncludeDemo(e.target.checked)} />
      Incluir contas de demonstração
    </label>
  )
}
