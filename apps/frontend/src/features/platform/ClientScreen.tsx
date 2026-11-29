import { Link, useParams } from 'react-router-dom'
import { SPORT_OPTIONS } from '../courts/courts'
import { fetchClient, fetchHistory } from './api'
import { actionLabel, actorLabel, dateTime, delta, lastSeen, money, monthYear, ROLE_COUNT } from './format'
import { Header, LoadState, SituationPill, Stat } from './parts'
import StatusAction from './StatusAction'
import { useLoad } from './useLoad'

const sportLabel = (value: string) => SPORT_OPTIONS.find((option) => option.value === value)?.label ?? value

export default function ClientScreen() {
  const { id = '' } = useParams<{ id: string }>()
  const detail = useLoad(`client:${id}`, () => fetchClient(id))
  const history = useLoad(`history:${id}`, () => fetchHistory(id))
  const client = detail.data?.id === id ? detail.data : null

  function reload() {
    detail.reload()
    history.reload()
  }

  return (
    <>
      <p><Link to="/plataforma/clientes">Voltar para Clientes</Link></p>
      <LoadState error={detail.error} loading={detail.stale} onRetry={reload} />
      {client && (
        <>
          <Header
            title={client.name}
            subtitle={`${client.slug ? `/${client.slug}` : 'sem link'} · cliente desde ${monthYear(client.since)}${client.isDemo ? ' · demonstração' : ''}`}
          >
            {client.slug && (
              <a className="btn btn--outline" href={`/${client.slug}`} target="_blank" rel="noopener noreferrer">
                Abrir lojinha
              </a>
            )}
          </Header>
          <StatusAction key={client.id} id={client.id} name={client.name} suspended={client.situation === 'SUSPENDED'} onChanged={reload} />
          {client.suspension && (
            <p className="plataforma-notice">
              Suspenso em {dateTime(client.suspension.at)}. Motivo: {client.suspension.reason ?? 'não informado'}
            </p>
          )}

          <section className="plataforma-stats" aria-label="Resumo">
            <Stat label="Situação" value={<SituationPill situation={client.situation} />} note={`última reserva: ${lastSeen(client.usage.lastReservationAt)}`} />
            <Stat label="Reservas (90 dias)" value={client.usage.reservations} delta={delta(client.usage.reservations, client.usage.previousReservations)} />
            <Stat label="Valor reservado (90 dias)" value={money(client.usage.bookedValue)} delta={delta(client.usage.bookedValue, client.usage.previousBookedValue)} />
            <div className="card plataforma-stat">
              <span className="kpi-label">Proprietário</span>
              <strong>{client.owner.name ?? '—'}</strong>
              {client.owner.email && <a href={`mailto:${client.owner.email}`}>{client.owner.email}</a>}
            </div>
          </section>

          <div className="plataforma-columns">
            <section className="card plataforma-columns__wide">
              <h2>Estrutura</h2>
              <div className="plataforma-node">
                <small>Organização (quem contrata)</small>
                <strong>{client.name}</strong>
              </div>
              <ul className="plataforma-tree">
                {client.units.map((unit, index) => (
                  <li key={unit.slug ?? index}>
                    <div className="plataforma-node">
                      <small>Unidade (lojinha)</small>
                      <strong>{unit.name ?? 'Sem nome'}</strong>
                    </div>
                    {unit.courts.length === 0 ? (
                      <p className="plataforma-muted">Nenhuma quadra cadastrada.</p>
                    ) : (
                      <ul className="plataforma-courts">
                        {unit.courts.map((court, i) => (
                          <li key={`${court.name}-${i}`} className={court.priced ? '' : 'plataforma-courts--warn'}>
                            <strong>{court.name}</strong>
                            <small>
                              {sportLabel(court.sport)} · {court.priced ? 'com preço' : 'sem preço'}
                              {!court.active && ' · desativada'}
                            </small>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
              <h3>Equipe com acesso</h3>
              <p className="plataforma-team">
                {ROLE_COUNT.filter(([role]) => client.team[role] > 0).map(([role, one, many]) => (
                  <span key={role} className="pill pill--info">
                    {client.team[role]} {client.team[role] === 1 ? one : many}
                  </span>
                ))}
              </p>
              <p className="plataforma-muted">Reservas e clientes finais da arena não aparecem aqui.</p>
            </section>

            <section className="card">
              <h2>Histórico de ações</h2>
              <LoadState error={history.error} loading={history.stale} onRetry={history.reload} />
              {history.data?.length === 0 && <p className="plataforma-muted">Nenhum registro ainda.</p>}
              <ul className="plataforma-history">
                {history.data?.map((entry, index) => (
                  <li key={`${entry.at}-${index}`}>
                    <strong>{actionLabel(entry.action)}</strong>
                    <small>{dateTime(entry.at)} · {actorLabel(entry.actor)}</small>
                    {entry.reason && <small>Motivo: {entry.reason}</small>}
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </>
      )}
    </>
  )
}
