import { useState } from 'react'
import { useSaveStatus } from '../../../shared/hooks/useSaveStatus'
import { SessionExpiredError } from '../../../shared/lib/api'
import { WEEKDAY_SHORT } from '../../agenda/weekGrid'
import { replacePriceRules } from '../courts'
import type { Court } from '../courts'
import { timeToMinutes, toDraft } from './drafts'
import type { PriceRuleDraft } from './drafts'
import type { BlockContext } from './blockContext'

/** Preços por horário: a lista em edição, o que está salvo e o salvamento. */
export function usePriceRules(court: Court, { setError, reloadCourt, onSessionExpired }: BlockContext) {
  const [rules, setRules] = useState<PriceRuleDraft[]>(court.priceRules.map(toDraft))
  const status = useSaveStatus()
  // O que está salvo no servidor (como texto), para saber o que está pendente.
  const [baseline, setBaseline] = useState(() => JSON.stringify(court.priceRules.map(toDraft)))
  // Resultado do "Gerar horários": avisa que gerar NÃO salva.
  const [generated, setGenerated] = useState<{ count: number; days: string } | null>(null)

  /** Troca os horários dos dias escolhidos pelos que o gerador produziu. */
  function applyGenerated(days: Set<number>, slots: PriceRuleDraft[]) {
    status.reset()
    setGenerated({
      count: slots.length,
      days: [...days].sort((a, b) => a - b).map((day) => WEEKDAY_SHORT[day]).join(', '),
    })
    setRules((current) => [...current.filter((rule) => !days.has(rule.dayOfWeek)), ...slots])
  }

  function add() {
    status.reset()
    setRules((current) => [...current, { dayOfWeek: 1, startTime: '08:00', endTime: '09:00', price: '' }])
  }

  function update(index: number, patch: Partial<PriceRuleDraft>) {
    status.reset()
    setRules((current) => current.map((rule, i) => (i === index ? { ...rule, ...patch } : rule)))
  }

  function remove(index: number) {
    status.reset()
    setRules((current) => current.filter((_, i) => i !== index))
  }

  async function save() {
    setError('')

    const invalid = rules.findIndex(
      (rule) => !rule.price || Number(rule.price) <= 0 || timeToMinutes(rule.endTime) <= timeToMinutes(rule.startTime),
    )
    if (invalid !== -1) {
      setError(`Confira o horário ${invalid + 1} da lista: informe um preço maior que zero e um fim depois do início.`)
      return
    }

    const ok = await status.run(async () => {
      try {
        await replacePriceRules(
          court.id,
          rules.map((rule) => ({
            dayOfWeek: rule.dayOfWeek,
            startMinute: timeToMinutes(rule.startTime),
            endMinute: timeToMinutes(rule.endTime),
            pricePerHour: Number(rule.price),
          })),
        )
      } catch (err) {
        if (err instanceof SessionExpiredError) onSessionExpired()
        throw err
      }
    })
    if (ok) {
      setBaseline(JSON.stringify(rules))
      setGenerated(null)
      reloadCourt()
    }
  }

  const dirty = JSON.stringify(rules) !== baseline
  return { rules, status, dirty, generated, applyGenerated, add, update, remove, save }
}
