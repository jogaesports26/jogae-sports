import { useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchOverview, type Overview } from './api'
import { delta, money, plural, SITUATION_HINT, SITUATION_LABEL, weekLabel } from './format'
import { usePlatform } from './context'
import { Bars, DemoToggle, Header, LoadState, Stat } from './parts'
import { useLoad } from './useLoad'

const PERIODS = [
  { days: 30, label: '30 dias' },
  { days: 90, label: '90 dias' },
  { days: 365, label: '12 meses' },
]

function WeeklyChart({ weeks }: { weeks: Overview['weekly'] }) {
  const max = Math.max(1, ...weeks.map((w) => w.reservations))
  return (
    <ol className="plataforma-weeks">
      {weeks.map((w) => (
        <li key={w.week}>
          <span className="plataforma-weeks__value">{w.reservations}</span>
          <span className="plataforma-weeks__track" aria-hidden="true">
            <span style={{ height: `${(w.reservations / max) * 100}%` }} />
          </span>
          <span className="plataforma-weeks__label">
            <span className="sr-only">semana de </span>
            {weekLabel(w.week)}
          </span>
        </li>
      ))}
    </ol>
  )
}

function Attention({ situations }: { situations: Overview['situations'] }) {
  const pending = (['SUSPENDED', 'STALLED', 'INCOMPLETE'] as const).filter((s) => situations[s] > 0)
  if (pending.length === 0) return <p className="plataforma-muted">Nada pendente agora.</p>
  return (
    <ul className="plataforma-list">
      {pending.map((s) => (
        <li key={s}>
          <Link to={`/plataforma/clientes?situacao=${s}`}>
            <strong>{plural(situations[s], SITUATION_LABEL[s].toLowerCase(), `${SITUATION_LABEL[s].toLowerCase()}s`)}</strong>
            <span className="plataforma-muted">{SITUATION_HINT[s]}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

export default function OverviewScreen() {
  const { includeDemo } = usePlatform()
  const [days, setDays] = useState(30)
  const { data, error, stale, reload } = useLoad(`overview:${days}:${includeDemo}`, () => fetchOverview(days, includeDemo))
  const totals = data?.totals

  return (
    <>
      <Header title="Visão geral" subtitle="Todas as arenas, com o período comparado ao anterior.">
        <div className="plataforma-chips" role="group" aria-label="Período">
          {PERIODS.map((p) => (
            <button key={p.days} type="button" className="plataforma-chip" aria-pressed={days === p.days} onClick={() => setDays(p.days)}>
              {p.label}
            </button>
          ))}
        </div>
      </Header>
      <DemoToggle />
      <LoadState error={error} loading={stale} onRetry={reload} />

      {data && totals && totals.organizations === 0 && (
        <p className="card">
          Nenhum cliente para mostrar. {includeDemo ? '' : 'Se hoje só há contas de teste, marque “Incluir contas de demonstração”.'}
        </p>
      )}

      {data && totals && totals.organizations > 0 && (
        <>
          <section className="plataforma-stats" aria-label="Indicadores">
            <Stat label="Arenas com reserva" value={`${totals.activeOrganizations} de ${totals.organizations}`} note="no período" />
            <Stat label="Quadras" value={totals.courts} note={`${plural(totals.newCourts, 'nova', 'novas')} no período`} />
            <Stat label="Reservas" value={totals.reservations} delta={delta(totals.reservations, totals.previousReservations)} />
            <Stat label="Valor reservado" value={money(totals.bookedValue)} delta={delta(totals.bookedValue, totals.previousBookedValue)} note="movimento das arenas, não é faturamento do Jogaê" />
            <Stat label="Jogadores" value={totals.players} note={`${plural(totals.newPlayers, 'novo', 'novos')} no período`} />
          </section>

          <div className="plataforma-columns">
            <section className="card plataforma-columns__wide">
              <h2>Reservas por semana</h2>
              <p className="plataforma-muted">Últimas 12 semanas; a atual inclui o que está marcado até domingo.</p>
              <WeeklyChart weeks={data.weekly} />
            </section>
            <section className="card">
              <h2>Precisa de você</h2>
              <Attention situations={data.situations} />
            </section>
          </div>

          <div className="plataforma-columns">
            <section className="card">
              <h2>Do cadastro à primeira reserva</h2>
              <Bars
                items={[
                  { label: 'Criou a conta', value: data.funnel.created, text: String(data.funnel.created) },
                  { label: 'Cadastrou quadra', value: data.funnel.withCourt, text: String(data.funnel.withCourt) },
                  { label: 'Definiu preços', value: data.funnel.withPrice, text: String(data.funnel.withPrice) },
                  { label: 'Teve a primeira reserva', value: data.funnel.withReservation, text: String(data.funnel.withReservation) },
                ]}
              />
            </section>
            <section className="card plataforma-columns__wide">
              <h2>Arenas com mais reservas</h2>
              {data.top.length === 0 ? (
                <p className="plataforma-muted">Nenhuma reserva no período.</p>
              ) : (
                <div className="plataforma-scroll">
                  <table className="plataforma-table">
                    <thead>
                      <tr>
                        <th scope="col">Arena</th>
                        <th scope="col" className="plataforma-num">Reservas</th>
                        <th scope="col" className="plataforma-num">Valor reservado</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.top.map((row) => (
                        <tr key={row.id}>
                          <td><Link to={`/plataforma/clientes/${row.id}`}>{row.name}</Link></td>
                          <td className="plataforma-num">{row.reservations}</td>
                          <td className="plataforma-num">{money(row.bookedValue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </>
  )
}
