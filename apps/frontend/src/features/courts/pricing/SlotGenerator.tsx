import { useState } from 'react'
import { formatDuration, WEEKDAY_SHORT } from '../../agenda/weekGrid'
import { generateSlots, generatorError, STEP_OPTIONS } from './drafts'
import type { PriceRuleDraft } from './drafts'

interface Props {
  stepMinutes: number
  onStepChange: (minutes: number) => void
  /** O último resultado, enquanto não for salvo. */
  generated: { count: number; days: string } | null
  onGenerate: (days: Set<number>, slots: PriceRuleDraft[]) => void
}

/** Preenche a lista de preços a partir do horário de funcionamento. Não salva. */
export default function SlotGenerator({ stepMinutes, onStepChange, generated, onGenerate }: Props) {
  const [genDays, setGenDays] = useState<Set<number>>(new Set())
  const [genOpen, setGenOpen] = useState('08:00')
  const [genClose, setGenClose] = useState('22:00')
  const [genPrice, setGenPrice] = useState('')
  const [genError, setGenError] = useState('')

  function toggleGenDay(day: number) {
    setGenDays((prev) => {
      const next = new Set(prev)
      if (next.has(day)) next.delete(day)
      else next.add(day)
      return next
    })
  }

  function handleGenerate() {
    const problem = generatorError({
      days: genDays,
      openTime: genOpen,
      closeTime: genClose,
      stepMinutes,
      price: genPrice,
    })
    setGenError(problem ?? '')
    if (problem) return
    onGenerate(genDays, generateSlots([...genDays], genOpen, genClose, stepMinutes, genPrice))
  }

  return (
    <>
      <h2>Gerar horários automaticamente</h2>
      <p className="court-pricing-page__hint">
        Informe o horário de funcionamento e os dias — os blocos de preço são gerados na
        duração escolhida, e você pode desabilitar individualmente os que não quiser depois.
        Essa duração é só pra organizar os preços: não limita a duração das reservas que os
        jogadores podem fazer (configure isso logo abaixo).
      </p>

      <div className="court-pricing-page__gen-days">
        {WEEKDAY_SHORT.map((label, day) => (
          <button
            key={day}
            type="button"
            className={`court-pricing-page__gen-day${genDays.has(day) ? ' court-pricing-page__gen-day--active' : ''}`}
            onClick={() => toggleGenDay(day)}
            aria-pressed={genDays.has(day)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="court-pricing-page__gen-row">
        <label className="court-pricing-page__gen-field field field--sm">
          <span>Abertura</span>
          <input
            className="input input--sm"
            type="time"
            value={genOpen}
            onChange={(event) => setGenOpen(event.target.value)}
          />
        </label>
        <label className="court-pricing-page__gen-field field field--sm">
          <span>Fechamento</span>
          <input
            className="input input--sm"
            type="time"
            value={genClose}
            onChange={(event) => setGenClose(event.target.value)}
          />
        </label>
        <label className="court-pricing-page__gen-field field field--sm">
          <span>Duração do horário</span>
          <select
            className="input input--sm"
            value={stepMinutes}
            onChange={(event) => onStepChange(Number(event.target.value))}
          >
            {STEP_OPTIONS.map((step) => (
              <option key={step} value={step}>
                {formatDuration(step)}
              </option>
            ))}
          </select>
        </label>
        <label className="court-pricing-page__gen-field field field--sm">
          <span>Preço por hora</span>
          <input
            className="input input--sm"
            type="number"
            min="0"
            step="0.01"
            placeholder="R$/hora"
            value={genPrice}
            onChange={(event) => setGenPrice(event.target.value)}
          />
        </label>
      </div>

      {genError && <p className="court-pricing-page__error">{genError}</p>}

      <button type="button" className="btn btn--outline btn--sm" onClick={handleGenerate}>
        Gerar horários
      </button>

      {generated && (
        <p className="court-pricing-page__generated" role="status">
          <strong>
            {generated.count} {generated.count === 1 ? 'horário gerado' : 'horários gerados'} ({generated.days}).
          </strong>{' '}
          Eles já estão na lista de preços abaixo, no lugar dos que esses dias tinham, mas ainda <strong>não foram salvos</strong>.{' '}
          <a href="#precos-por-horario">Ver a lista</a>
        </p>
      )}
    </>
  )
}
