import { useState } from 'react'
import { useCourtDetailContext } from './CourtDetailLayout'
import SaveStatus from '../../shared/panel/SaveStatus'
import { useSaveStatus } from '../../shared/hooks/useSaveStatus'
import { useUnsavedChangesGuard } from '../../shared/hooks/useUnsavedChangesGuard'
import { SessionExpiredError } from '../../shared/lib/api'
import {
  replacePriceRules,
  replaceRecurringMaintenanceBlocks,
  updateCourt,
  WEEKDAY_LABELS,
} from './courts'
import type { PriceRule, RecurringMaintenanceBlock } from './courts'
import { formatDuration, WEEKDAY_SHORT } from '../agenda/weekGrid'
import './CourtPricingPage.css'

interface PriceRuleDraft {
  dayOfWeek: number
  startTime: string
  endTime: string
  price: string
}

interface BlockDraft {
  dayOfWeek: number
  startTime: string
  endTime: string
  reason: string
}

const STEP_OPTIONS = [15, 30, 45, 60, 90, 120]
const MAX_DURATION_OPTIONS = [60, 90, 120, 150, 180, 240, 300, 360, 480]
const MAX_GENERATED_SLOTS = 300

function minutesToTime(minutes: number) {
  const hours = Math.floor(minutes / 60).toString().padStart(2, '0')
  const mins = (minutes % 60).toString().padStart(2, '0')
  return `${hours}:${mins}`
}

function timeToMinutes(time: string) {
  const [hours, mins] = time.split(':').map(Number)
  return hours * 60 + mins
}

function toDraft(rule: PriceRule): PriceRuleDraft {
  return {
    dayOfWeek: rule.dayOfWeek,
    startTime: minutesToTime(rule.startMinute),
    endTime: minutesToTime(rule.endMinute),
    price: rule.pricePerHour,
  }
}

function toBlockDraft(block: RecurringMaintenanceBlock): BlockDraft {
  return {
    dayOfWeek: block.dayOfWeek,
    startTime: minutesToTime(block.startMinute),
    endTime: minutesToTime(block.endMinute),
    reason: block.reason ?? '',
  }
}

function generateSlots(
  days: number[],
  openTime: string,
  closeTime: string,
  stepMinutes: number,
  price: string,
): PriceRuleDraft[] {
  const openMinute = timeToMinutes(openTime)
  const closeMinute = timeToMinutes(closeTime)
  const slots: PriceRuleDraft[] = []

  for (const day of days) {
    for (let start = openMinute; start + stepMinutes <= closeMinute; start += stepMinutes) {
      slots.push({
        dayOfWeek: day,
        startTime: minutesToTime(start),
        endTime: minutesToTime(start + stepMinutes),
        price,
      })
    }
  }

  return slots
}

function PendingChip({ dirty }: { dirty: boolean }) {
  if (!dirty) return null
  return (
    <span className="court-pricing-page__pending">
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M8 4.5v4M8 11.5v.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="8" cy="8" r="6.2" stroke="currentColor" strokeWidth="1.4" />
      </svg>
      Alterações não salvas
    </span>
  )
}

export default function CourtPricingPage() {
  const { court, reloadCourt, onSessionExpired } = useCourtDetailContext()
  const [priceRules, setPriceRules] = useState<PriceRuleDraft[]>(court.priceRules.map(toDraft))
  const [blocks, setBlocks] = useState<BlockDraft[]>(court.recurringMaintenanceBlocks.map(toBlockDraft))
  const [error, setError] = useState('')
  const pricesStatus = useSaveStatus()
  const blocksStatus = useSaveStatus()
  const settingsStatus = useSaveStatus()
  // O que está salvo no servidor (como texto), para saber o que está pendente em cada bloco.
  const [pricesBaseline, setPricesBaseline] = useState(() => JSON.stringify(court.priceRules.map(toDraft)))
  const [blocksBaseline, setBlocksBaseline] = useState(() => JSON.stringify(court.recurringMaintenanceBlocks.map(toBlockDraft)))
  // Resultado do "Gerar horários": avisa que gerar NÃO salva.
  const [generated, setGenerated] = useState<{ count: number; days: string } | null>(null)

  const [genDays, setGenDays] = useState<Set<number>>(new Set())
  const [genOpen, setGenOpen] = useState('08:00')
  const [genClose, setGenClose] = useState('22:00')
  const [genStep, setGenStep] = useState(STEP_OPTIONS.includes(court.slotStepMinutes) ? court.slotStepMinutes : 60)
  const [genPrice, setGenPrice] = useState('')
  const [genError, setGenError] = useState('')

  const [minBookingMinutes, setMinBookingMinutes] = useState(court.minBookingMinutes)
  const [maxBookingMinutes, setMaxBookingMinutes] = useState(court.maxBookingMinutes)
  const [bookingStepMinutes, setBookingStepMinutes] = useState(
    STEP_OPTIONS.includes(court.bookingStepMinutes) ? court.bookingStepMinutes : 30,
  )
  const settingsNow = JSON.stringify({ minBookingMinutes, maxBookingMinutes, bookingStepMinutes })
  const [settingsBaseline, setSettingsBaseline] = useState(() =>
    JSON.stringify({
      minBookingMinutes: court.minBookingMinutes,
      maxBookingMinutes: court.maxBookingMinutes,
      bookingStepMinutes: STEP_OPTIONS.includes(court.bookingStepMinutes) ? court.bookingStepMinutes : 30,
    }),
  )
  const pricesDirty = JSON.stringify(priceRules) !== pricesBaseline
  const blocksDirty = JSON.stringify(blocks) !== blocksBaseline
  // A "duração do horário" do gerador (genStep) é só o valor inicial do gerador: vai junto no próximo salvamento das regras de reserva.
  const settingsDirty = settingsNow !== settingsBaseline
  useUnsavedChangesGuard(pricesDirty || blocksDirty || settingsDirty)

  function toggleGenDay(day: number) {
    setGenDays((prev) => {
      const next = new Set(prev)
      if (next.has(day)) next.delete(day)
      else next.add(day)
      return next
    })
  }

  function handleGenerate() {
    setGenError('')

    if (genDays.size === 0) {
      setGenError('Selecione pelo menos um dia da semana')
      return
    }

    const openMinute = timeToMinutes(genOpen)
    const closeMinute = timeToMinutes(genClose)
    if (closeMinute <= openMinute) {
      setGenError('O horário de fechamento deve ser depois do de abertura')
      return
    }

    if (!genPrice || Number(genPrice) <= 0) {
      setGenError('Informe um preço por hora válido')
      return
    }

    const slotsPerDay = Math.floor((closeMinute - openMinute) / genStep)
    if (slotsPerDay * genDays.size > MAX_GENERATED_SLOTS) {
      setGenError('Isso geraria horários demais de uma vez — tente um passo maior ou um intervalo menor')
      return
    }

    const slots = generateSlots([...genDays], genOpen, genClose, genStep, genPrice)
    pricesStatus.reset()
    setGenerated({
      count: slots.length,
      days: [...genDays].sort((a, b) => a - b).map((day) => WEEKDAY_SHORT[day]).join(', '),
    })
    setPriceRules((rules) => [...rules.filter((rule) => !genDays.has(rule.dayOfWeek)), ...slots])
  }

  function addPriceRule() {
    pricesStatus.reset()
    setPriceRules((rules) => [...rules, { dayOfWeek: 1, startTime: '08:00', endTime: '09:00', price: '' }])
  }

  function updatePriceRule(index: number, patch: Partial<PriceRuleDraft>) {
    pricesStatus.reset()
    setPriceRules((rules) => rules.map((rule, i) => (i === index ? { ...rule, ...patch } : rule)))
  }

  function removePriceRule(index: number) {
    pricesStatus.reset()
    setPriceRules((rules) => rules.filter((_, i) => i !== index))
  }

  async function handleSavePriceRules() {
    setError('')

    const invalid = priceRules.findIndex(
      (rule) => !rule.price || Number(rule.price) <= 0 || timeToMinutes(rule.endTime) <= timeToMinutes(rule.startTime),
    )
    if (invalid !== -1) {
      setError(`Confira o horário ${invalid + 1} da lista: informe um preço maior que zero e um fim depois do início.`)
      return
    }

    const ok = await pricesStatus.run(async () => {
      try {
        await replacePriceRules(
          court.id,
          priceRules.map((rule) => ({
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
      setPricesBaseline(JSON.stringify(priceRules))
      setGenerated(null)
      reloadCourt()
    }
  }

  async function handleSaveSettings() {
    setError('')
    const ok = await settingsStatus.run(async () => {
      try {
        await updateCourt(court.id, {
          minBookingMinutes,
          maxBookingMinutes,
          bookingStepMinutes,
          slotStepMinutes: genStep,
        })
      } catch (err) {
        if (err instanceof SessionExpiredError) onSessionExpired()
        throw err
      }
    })
    if (ok) {
      setSettingsBaseline(settingsNow)
      reloadCourt()
    }
  }

  function addBlock() {
    blocksStatus.reset()
    setBlocks((rows) => [...rows, { dayOfWeek: 1, startTime: '08:00', endTime: '09:00', reason: '' }])
  }

  function updateBlock(index: number, patch: Partial<BlockDraft>) {
    blocksStatus.reset()
    setBlocks((rows) => rows.map((row, i) => (i === index ? { ...row, ...patch } : row)))
  }

  function removeBlock(index: number) {
    blocksStatus.reset()
    setBlocks((rows) => rows.filter((_, i) => i !== index))
  }

  async function handleSaveBlocks() {
    setError('')

    const invalid = blocks.findIndex((block) => timeToMinutes(block.endTime) <= timeToMinutes(block.startTime))
    if (invalid !== -1) {
      setError(`Confira o bloqueio ${invalid + 1}: o fim precisa ser depois do início.`)
      return
    }

    const ok = await blocksStatus.run(async () => {
      try {
        await replaceRecurringMaintenanceBlocks(
          court.id,
          blocks.map((block) => ({
            dayOfWeek: block.dayOfWeek,
            startMinute: timeToMinutes(block.startTime),
            endMinute: timeToMinutes(block.endTime),
            reason: block.reason || undefined,
          })),
        )
      } catch (err) {
        if (err instanceof SessionExpiredError) onSessionExpired()
        throw err
      }
    })
    if (ok) {
      setBlocksBaseline(JSON.stringify(blocks))
      reloadCourt()
    }
  }

  const rulesByDay = new Map<number, { rule: PriceRuleDraft; index: number }[]>()
  priceRules.forEach((rule, index) => {
    const list = rulesByDay.get(rule.dayOfWeek) ?? []
    list.push({ rule, index })
    rulesByDay.set(rule.dayOfWeek, list)
  })

  return (
    <div className="court-pricing-page">
      {error && <p className="court-pricing-page__error" role="alert">{error}</p>}

      {(pricesDirty || blocksDirty || settingsDirty) && (
        <p className="court-pricing-page__summary" role="status">
          <strong>Falta salvar:</strong>{' '}
          {[
            settingsDirty && <a key="s" href="#regras-de-reserva">regras de reserva</a>,
            pricesDirty && <a key="p" href="#precos-por-horario">preços</a>,
            blocksDirty && <a key="b" href="#bloqueios-recorrentes">bloqueios recorrentes</a>,
          ]
            .filter(Boolean)
            .flatMap((item, index) => (index === 0 ? [item] : [', ', item]))}
          . Cada bloco tem o seu botão de salvar.
        </p>
      )}

      <div className="court-pricing-page__grid">
      <section className="court-pricing-page__section">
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
              value={genStep}
              onChange={(event) => setGenStep(Number(event.target.value))}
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

        <div className="court-pricing-page__settings" id="regras-de-reserva">
          <div className="court-pricing-page__section-head">
            <h3>Regras de reserva</h3>
            <PendingChip dirty={settingsDirty} />
          </div>
          <p className="court-pricing-page__hint">
            Essas opções controlam o que o jogador vê na tela de reserva — independente de como
            os preços foram cadastrados acima.
          </p>
          <label className="court-pricing-page__gen-field field field--sm">
            <span>Intervalo entre horários oferecidos</span>
            <select
              className="input input--sm"
              value={bookingStepMinutes}
              onChange={(event) => setBookingStepMinutes(Number(event.target.value))}
            >
              {STEP_OPTIONS.map((step) => (
                <option key={step} value={step}>
                  {formatDuration(step)}
                </option>
              ))}
            </select>
          </label>
          <label className="court-pricing-page__gen-field field field--sm">
            <span>Duração mínima de uma reserva</span>
            <select
              className="input input--sm"
              value={minBookingMinutes}
              onChange={(event) => setMinBookingMinutes(Number(event.target.value))}
            >
              {STEP_OPTIONS.map((step) => (
                <option key={step} value={step}>
                  {formatDuration(step)}
                </option>
              ))}
            </select>
          </label>
          <label className="court-pricing-page__gen-field field field--sm">
            <span>Duração máxima de uma reserva</span>
            <select
              className="input input--sm"
              value={maxBookingMinutes ?? ''}
              onChange={(event) => setMaxBookingMinutes(event.target.value ? Number(event.target.value) : null)}
            >
              <option value="">Sem limite</option>
              {MAX_DURATION_OPTIONS.map((step) => (
                <option key={step} value={step}>
                  {formatDuration(step)}
                </option>
              ))}
            </select>
          </label>
          <div className="court-pricing-page__save-row court-pricing-page__settings-save">
            <button
              type="button"
              className="btn btn--primary btn--sm"
              onClick={handleSaveSettings}
              disabled={settingsStatus.state === 'saving' || !settingsDirty}
            >
              Salvar regras de reserva
            </button>
            <SaveStatus state={settingsStatus.state} message={settingsStatus.message} />
          </div>
        </div>
      </section>

      <section className="court-pricing-page__section">
        <div className="court-pricing-page__section-head">
          <h2 id="precos-por-horario">Preços por horário</h2>
          <PendingChip dirty={pricesDirty} />
        </div>
        <p className="court-pricing-page__hint">
          Defina o valor da hora por dia da semana. Só os horários com uma regra cadastrada ficam
          disponíveis pra reserva. Clique no × de um horário pra desabilitá-lo.
        </p>

        {[...rulesByDay.keys()].sort((a, b) => a - b).map((day) => (
          <div className="court-pricing-page__day-group" key={day}>
            <strong>{WEEKDAY_LABELS[day]}</strong>
            <div className="court-pricing-page__chips">
              {rulesByDay.get(day)!.map(({ rule, index }) => (
                <span className="court-pricing-page__chip" key={index}>
                  {rule.startTime}–{rule.endTime} · R$ {rule.price || '0'}
                  <button
                    type="button"
                    onClick={() => removePriceRule(index)}
                    aria-label={`Remover horário ${rule.startTime}–${rule.endTime} de ${WEEKDAY_LABELS[day]}`}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          </div>
        ))}

        {priceRules.length === 0 && (
          <p className="court-pricing-page__hint">Nenhum horário cadastrado ainda.</p>
        )}

        <details className="court-pricing-page__manual">
          <summary>Adicionar horário manualmente (preço especial, exceção etc.)</summary>
          {priceRules.map((rule, index) => (
            <div className="court-pricing-page__row" key={index}>
              <select
                className="input input--sm"
                value={rule.dayOfWeek}
                aria-label={`Dia da semana da regra ${index + 1}`}
                onChange={(event) => updatePriceRule(index, { dayOfWeek: Number(event.target.value) })}
              >
                {WEEKDAY_LABELS.map((label, day) => (
                  <option key={day} value={day}>
                    {label}
                  </option>
                ))}
              </select>
              <input
                className="input input--sm"
                type="time"
                aria-label={`Início da regra ${index + 1}`}
                value={rule.startTime}
                onChange={(event) => updatePriceRule(index, { startTime: event.target.value })}
              />
              <span>até</span>
              <input
                className="input input--sm"
                type="time"
                aria-label={`Fim da regra ${index + 1}`}
                value={rule.endTime}
                onChange={(event) => updatePriceRule(index, { endTime: event.target.value })}
              />
              <input
                className="input input--sm"
                type="number"
                min="0"
                step="0.01"
                placeholder="R$/hora"
                aria-label={`Preço por hora da regra ${index + 1}`}
                value={rule.price}
                onChange={(event) => updatePriceRule(index, { price: event.target.value })}
              />
              <button
                type="button"
                className="court-pricing-page__remove-row"
                onClick={() => removePriceRule(index)}
                aria-label={`Remover regra ${index + 1}`}
              >
                ×
              </button>
            </div>
          ))}

          <button type="button" className="court-pricing-page__add-row" onClick={addPriceRule}>
            + Adicionar horário
          </button>
        </details>

        <div className="court-pricing-page__save-row">
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={handleSavePriceRules}
            disabled={pricesStatus.state === 'saving' || !pricesDirty}
          >
            Salvar preços
          </button>
          <SaveStatus state={pricesStatus.state} message={pricesStatus.message} />
        </div>
      </section>

      <section className="court-pricing-page__section">
        <div className="court-pricing-page__section-head">
          <h2 id="bloqueios-recorrentes">Bloqueios recorrentes</h2>
          <PendingChip dirty={blocksDirty} />
        </div>
        <p className="court-pricing-page__hint">
          Horários que ficam sempre indisponíveis nesse dia da semana — por exemplo, manutenção toda
          segunda de manhã. Diferente do bloqueio pontual (na aba Manutenção), esse se repete toda
          semana.
        </p>

        {blocks.map((block, index) => (
          <div className="court-pricing-page__row" key={index}>
            <select
              className="input input--sm"
              value={block.dayOfWeek}
              aria-label={`Dia da semana do bloqueio ${index + 1}`}
              onChange={(event) => updateBlock(index, { dayOfWeek: Number(event.target.value) })}
            >
              {WEEKDAY_LABELS.map((label, day) => (
                <option key={day} value={day}>
                  {label}
                </option>
              ))}
            </select>
            <input
              className="input input--sm"
              type="time"
              aria-label={`Início do bloqueio ${index + 1}`}
              value={block.startTime}
              onChange={(event) => updateBlock(index, { startTime: event.target.value })}
            />
            <span>até</span>
            <input
              className="input input--sm"
              type="time"
              aria-label={`Fim do bloqueio ${index + 1}`}
              value={block.endTime}
              onChange={(event) => updateBlock(index, { endTime: event.target.value })}
            />
            <input
              className="input input--sm"
              type="text"
              placeholder="Motivo (opcional)"
              aria-label={`Motivo do bloqueio ${index + 1}`}
              value={block.reason}
              onChange={(event) => updateBlock(index, { reason: event.target.value })}
            />
            <button
              type="button"
              className="court-pricing-page__remove-row"
              onClick={() => removeBlock(index)}
              aria-label={`Remover bloqueio ${index + 1}`}
            >
              ×
            </button>
          </div>
        ))}

        <button type="button" className="court-pricing-page__add-row" onClick={addBlock}>
          + Adicionar bloqueio
        </button>

        <div className="court-pricing-page__save-row">
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={handleSaveBlocks}
            disabled={blocksStatus.state === 'saving' || !blocksDirty}
          >
            Salvar bloqueios
          </button>
          <SaveStatus state={blocksStatus.state} message={blocksStatus.message} />
        </div>
      </section>
      </div>
    </div>
  )
}
