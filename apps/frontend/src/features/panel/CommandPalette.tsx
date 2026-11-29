import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { fetchCourts } from '../courts/courts'
import type { Court } from '../courts/courts'
import { fetchReservationByCode } from '../agenda/reservations'
import type { ReservationByCode } from '../agenda/reservations'
import { toDateInputValue } from '../agenda/weekGrid'
import { fetchCustomers } from '../customers/customers'
import type { Customer } from '../customers/customers'
import './CommandPalette.css'

interface PaletteItem {
  id: string
  label: string
  hint?: string
  to: string
}

interface CommandPaletteProps {
  open: boolean
  onClose: () => void
  /** Telas que o usuário pode abrir (já filtradas pelo papel). `keywords` são apelidos: "desconto" acha Cupons. */
  destinations: { label: string; to: string; keywords?: string[] }[]
  canSearchCustomers: boolean
}

function normalize(value: string) {
  return value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
}

export default function CommandPalette({ open, onClose, destinations, canSearchCustomers }: CommandPaletteProps) {
  const navigate = useNavigate()
  const dialogRef = useRef<HTMLDialogElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [query, setQuery] = useState('')
  const [customers, setCustomers] = useState<Customer[]>([])
  const [courts, setCourts] = useState<Court[]>([])
  const [active, setActive] = useState(0)
  const [byCode, setByCode] = useState<ReservationByCode | null>(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      dialog.showModal()
      inputRef.current?.focus()
    }
    if (!open && dialog.open) dialog.close()
  }, [open])

  // As telas de cada quadra (agenda, preços, fila, manutenção) entram na busca quando a paleta abre.
  useEffect(() => {
    if (!open) return
    fetchCourts()
      .then(setCourts)
      .catch(() => setCourts([]))
  }, [open])

  // Busca de clientes só depois de digitar (evita carregar a lista toda ao abrir).
  useEffect(() => {
    const term = query.trim()
    if (!open || !canSearchCustomers || term.length < 2) return
    let cancelled = false
    const timer = window.setTimeout(() => {
      fetchCustomers({ q: term, porPagina: 5 })
        .then((result) => !cancelled && setCustomers(result.items))
        .catch(() => !cancelled && setCustomers([]))
    }, 250)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [query, open, canSearchCustomers])

  // Código do comprovante (8 caracteres): leva direto à reserva na agenda.
  const code = /^[0-9a-f]{8}$/i.test(query.trim()) ? query.trim() : ''
  useEffect(() => {
    if (!open || !code) return
    let cancelled = false
    fetchReservationByCode(code)
      .then((result) => !cancelled && setByCode(result))
      .catch(() => !cancelled && setByCode(null))
    return () => {
      cancelled = true
    }
  }, [code, open])

  const items = useMemo<PaletteItem[]>(() => {
    const term = normalize(query.trim())
    const tokens = term.split(/\s+/).filter(Boolean)

    const courtScreens = courts.flatMap((court) => [
      { label: `${court.name} · Agenda`, to: `/painel/quadras/${court.id}/agenda`, keywords: ['quadra', 'semana', 'reservas'] },
      { label: `${court.name} · Preços e disponibilidade`, to: `/painel/quadras/${court.id}/precos`, keywords: ['quadra', 'preco', 'valor', 'horarios', 'bloqueio'] },
      { label: `${court.name} · Fila de espera`, to: `/painel/quadras/${court.id}/fila-de-espera`, keywords: ['quadra', 'avise-me'] },
      { label: `${court.name} · Manutenção`, to: `/painel/quadras/${court.id}/manutencao`, keywords: ['quadra', 'bloqueio', 'obra', 'limpeza'] },
    ])
    const seen = new Set<string>()
    const all = [...destinations, ...courtScreens].filter((d) => (seen.has(d.to) ? false : (seen.add(d.to), true)))

    const screens = all
      .map((d, index) => {
        const label = normalize(d.label)
        const haystack = `${label} ${(d.keywords ?? []).map(normalize).join(' ')}`
        if (!tokens.every((token) => haystack.includes(token))) return null
        const score = !term ? 0 : label.startsWith(term) ? 0 : label.includes(term) ? 1 : 2
        return { id: `d-${d.to}`, label: d.label, hint: 'Ir para', to: d.to, score, index }
      })
      .filter((item): item is NonNullable<typeof item> => item !== null)
      .sort((a, b) => a.score - b.score || a.index - b.index)
      .slice(0, term ? 8 : 10)
      .map(({ id, label, hint, to }) => ({ id, label, hint, to }))

    const people =
      term.length >= 2
        ? customers.map((c) => ({
            id: `c-${c.phone}`,
            label: c.name,
            hint: c.phone,
            to: `/painel/clientes?busca=${encodeURIComponent(c.phone)}`,
          }))
        : []
    const reservation =
      code && byCode && byCode.id.toLowerCase().startsWith(code.toLowerCase())
        ? [
            {
              id: `r-${byCode.id}`,
              label: `Reserva ${code.toUpperCase()} · ${byCode.courtName}`,
              hint: `${new Date(byCode.startsAt).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}${
                byCode.customerName ? ` · ${byCode.customerName}` : ''
              }`,
              to: `/painel/quadras/${byCode.courtId}/agenda?reserva=${byCode.id}&semana=${toDateInputValue(new Date(byCode.startsAt))}`,
            },
          ]
        : []
    return [...reservation, ...screens, ...people]
  }, [query, destinations, customers, courts, code, byCode])

  function close() {
    setQuery('')
    setCustomers([])
    setByCode(null)
    setActive(0)
    onClose()
  }

  function choose(item: PaletteItem | undefined) {
    if (!item) return
    close()
    navigate(item.to)
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActive((i) => Math.min(i + 1, items.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActive((i) => Math.max(i - 1, 0))
    } else if (event.key === 'Enter') {
      event.preventDefault()
      choose(items[active])
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="palette"
      aria-label="Busca rápida"
      onClose={close}
      onClick={(event) => {
        if (event.target === dialogRef.current) close()
      }}
    >
      <input
        ref={inputRef}
        className="palette__input"
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-list"
        aria-activedescendant={items[active] ? `palette-${active}` : undefined}
        aria-label="Buscar tela, cliente ou código da reserva"
        placeholder={canSearchCustomers ? 'Buscar tela, cliente ou código da reserva...' : 'Buscar tela ou código da reserva...'}
        value={query}
        onChange={(event) => {
          setQuery(event.target.value)
          setActive(0)
        }}
        onKeyDown={handleKeyDown}
      />
      <ul id="palette-list" role="listbox" className="palette__list">
        {items.length === 0 && <li className="palette__empty">Nada encontrado.</li>}
        {items.map((item, index) => (
          <li
            key={item.id}
            id={`palette-${index}`}
            role="option"
            aria-selected={index === active}
            className={`palette__item${index === active ? ' palette__item--active' : ''}`}
            onMouseEnter={() => setActive(index)}
            onClick={() => choose(item)}
          >
            <span>{item.label}</span>
            {item.hint && <small>{item.hint}</small>}
          </li>
        ))}
      </ul>
    </dialog>
  )
}
