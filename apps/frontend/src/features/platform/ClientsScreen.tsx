import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { fetchClients } from './api'
import { lastSeen, money, monthYear, SITUATION_LABEL, SITUATIONS } from './format'
import { usePlatform } from './context'
import { DemoToggle, Header, LoadState, SituationPill } from './parts'
import { useLoad } from './useLoad'

export default function ClientsScreen() {
  const { includeDemo } = usePlatform()
  const [params, setParams] = useSearchParams()
  const fromUrl = params.get('situacao')
  const situation = SITUATIONS.find((s) => s === fromUrl)
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(1)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setTerm(search.trim())
      setPage(1)
    }, 300)
    return () => window.clearTimeout(timer)
  }, [search])

  const { data, error, stale, reload } = useLoad(`clients:${situation}:${term}:${page}:${includeDemo}`, () =>
    fetchClients({ situacao: situation, q: term, pagina: page, demonstracao: includeDemo }),
  )
  const all = data ? SITUATIONS.reduce((sum, s) => sum + data.situations[s], 0) : null

  function choose(next?: string) {
    setPage(1)
    setParams(next ? { situacao: next } : {}, { replace: true })
  }

  return (
    <>
      <Header title="Clientes" subtitle="Quem contrata o Jogaê. Reservas e valores dos últimos 30 dias." />
      <DemoToggle />
      <div className="plataforma-toolbar">
        <div className="plataforma-chips" role="group" aria-label="Filtrar por situação">
          <button type="button" className="plataforma-chip" aria-pressed={!situation} onClick={() => choose()}>
            Todos{all !== null && ` · ${all}`}
          </button>
          {SITUATIONS.map((s) => (
            <button key={s} type="button" className="plataforma-chip" aria-pressed={situation === s} onClick={() => choose(s)}>
              {SITUATION_LABEL[s]}
              {data && ` · ${data.situations[s]}`}
            </button>
          ))}
        </div>
        <input
          className="input plataforma-search"
          type="search"
          aria-label="Buscar arena, proprietário, e-mail ou link"
          placeholder="Buscar arena, proprietário ou link"
          maxLength={80}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      <LoadState error={error} loading={stale} onRetry={reload} />

      {data && data.items.length === 0 && (
        <p className="card">
          Nenhum cliente encontrado.{' '}
          {!includeDemo && !term && !situation ? 'Se hoje só há contas de teste, marque “Incluir contas de demonstração”.' : ''}
        </p>
      )}

      {data && data.items.length > 0 && (
        <div className="card plataforma-scroll">
          <table className="plataforma-table plataforma-table--wide">
            <thead>
              <tr>
                <th scope="col">Arena</th>
                <th scope="col">Situação</th>
                <th scope="col">Proprietário</th>
                <th scope="col" className="plataforma-num">Quadras</th>
                <th scope="col" className="plataforma-num">Reservas</th>
                <th scope="col" className="plataforma-num">Valor reservado</th>
                <th scope="col">Última reserva</th>
                <th scope="col">Cliente desde</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((client) => (
                <tr key={client.id}>
                  <td>
                    <Link to={`/plataforma/clientes/${client.id}`}><strong>{client.name}</strong></Link>
                    <small>
                      {client.slug ? `/${client.slug}` : 'sem link'}
                      {client.isDemo && ' · demonstração'}
                    </small>
                  </td>
                  <td><SituationPill situation={client.situation} /></td>
                  <td>
                    {client.owner.name ?? '—'}
                    <small>{client.owner.email}</small>
                  </td>
                  <td className="plataforma-num">{client.courts}</td>
                  <td className="plataforma-num">{client.reservations}</td>
                  <td className="plataforma-num">{money(client.bookedValue)}</td>
                  <td>{lastSeen(client.lastReservationAt)}</td>
                  <td>{monthYear(client.since)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && data.totalPaginas > 1 && (
        <nav className="plataforma-pager" aria-label="Paginação">
          <button type="button" className="btn btn--outline btn--sm" disabled={data.pagina <= 1} onClick={() => setPage(data.pagina - 1)}>
            Anterior
          </button>
          <span>Página {data.pagina} de {data.totalPaginas}</span>
          <button type="button" className="btn btn--outline btn--sm" disabled={data.pagina >= data.totalPaginas} onClick={() => setPage(data.pagina + 1)}>
            Próxima
          </button>
        </nav>
      )}
    </>
  )
}
