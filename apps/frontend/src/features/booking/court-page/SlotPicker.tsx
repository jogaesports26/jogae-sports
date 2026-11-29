import { useState } from 'react'
import { formatDuration, formatMinutes } from '../../agenda/weekGrid'
import { groupFullHours } from '../../agenda/slotGrouping'
import { PERIODS, periodOf } from './daySlots'
import type { Period, PendingSlot, SlotView, WaitlistSlot } from './daySlots'
import { formatDayLabel, formatSlotPrice } from './labels'

interface Props {
  days: Date[]
  selectedDayIndex: number
  onSelectDay: (index: number) => void
  /** Quantos horários livres o dia tem para a duração escolhida. */
  dayStartsCount: (index: number) => number
  dayGrid: number[]
  slots: SlotView[]
  duration: number
  bookingStepMinutes: number
  pendingSlot: PendingSlot | null
  onPick: (slot: PendingSlot) => void
  onJoinWaitlist: (slot: WaitlistSlot) => void
}

/** Lista de horários do dia, por período, com a sugestão de outro dia quando não há nenhum. */
export default function SlotPicker({
  days,
  selectedDayIndex,
  onSelectDay,
  dayStartsCount,
  dayGrid,
  slots,
  duration,
  bookingStepMinutes,
  pendingSlot,
  onPick,
  onJoinWaitlist,
}: Props) {
  const [period, setPeriod] = useState<Period | null>(null)
  const [showAllStarts, setShowAllStarts] = useState(false)
  const selectedDay = days[selectedDayIndex]
  const selectedDayLabel = formatDayLabel(selectedDay)

  const availablePrices = slots.flatMap((slot) => (slot.kind === 'available' ? [slot.price] : []))
  const lowestPrice = availablePrices.length > 0 ? Math.min(...availablePrices) : null
  const hasPriceVariation = lowestPrice !== null && Math.max(...availablePrices) > lowestPrice

  const suggestedDayIndex = [
    ...days.map((_, index) => index).filter((index) => index > selectedDayIndex),
    ...days.map((_, index) => index).filter((index) => index < selectedDayIndex),
  ].find((index) => dayStartsCount(index) > 0)
  const suggestionButton =
    suggestedDayIndex !== undefined ? (
      <button type="button" className="btn btn--outline btn--sm booking-section__suggestion" onClick={() => onSelectDay(suggestedDayIndex)}>
        Ver {formatDayLabel(days[suggestedDayIndex])} · {dayStartsCount(suggestedDayIndex)}{' '}
        {dayStartsCount(suggestedDayIndex) === 1 ? 'horário livre' : 'horários livres'}
      </button>
    ) : (
      <p className="booking-section__empty">Sem horários livres nos próximos 7 dias. Fale com o local pra combinar.</p>
    )

  // Horários de 30 em 30 min: a lista começa só com os da hora cheia (o escolhido nunca some); "ver todos" mostra o resto.
  const { listed, hiddenCount, canToggle } = groupFullHours(
    slots,
    bookingStepMinutes,
    showAllStarts,
    (slot) => pendingSlot?.startMinute === slot.startMinute,
  )
  const periodsWithSlots = PERIODS.filter((item) => listed.some((slot) => periodOf(slot.startMinute) === item.key))
  const activePeriod =
    period && periodsWithSlots.some((item) => item.key === period) ? period : (periodsWithSlots[0]?.key ?? null)
  const visibleSlots = periodsWithSlots.length > 1 ? listed.filter((slot) => periodOf(slot.startMinute) === activePeriod) : listed
  const availableCountByPeriod = (key: Period) =>
    listed.filter((slot) => slot.kind === 'available' && periodOf(slot.startMinute) === key).length

  return (
    <section className="booking-section">
      <h2 className="booking-section__title">Horários · {selectedDayLabel}</h2>
      {dayGrid.length === 0 ? (
        <div className="booking-section__empty-block">
          <p className="booking-section__empty">Sem horários disponíveis nesse dia.</p>
          {suggestionButton}
        </div>
      ) : slots.length === 0 ? (
        <div className="booking-section__empty-block">
          <p className="booking-section__empty">
            Nenhum horário livre de {formatDuration(duration)} nesse dia. Tente uma duração menor ou outro dia.
          </p>
          {suggestionButton}
        </div>
      ) : (
        <>
          {hasPriceVariation && (
            <p className="booking-section__hint">
              Preço total pra {formatDuration(duration)}. Em verde, os horários mais baratos do dia.
            </p>
          )}
          {periodsWithSlots.length > 1 && (
            <div className="period-tabs" role="tablist" aria-label="Período do dia">
              {periodsWithSlots.map((item) => (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={activePeriod === item.key}
                  className={`period-tab${activePeriod === item.key ? ' period-tab--active' : ''}`}
                  onClick={() => setPeriod(item.key)}
                >
                  {item.label}
                  <span className="period-tab__count">{availableCountByPeriod(item.key)}</span>
                </button>
              ))}
            </div>
          )}
          <div className="time-pills">
            {visibleSlots.map((slot) => {
              if (slot.kind === 'taken') {
                return (
                  <div key={slot.startMinute} className="time-pill time-pill--taken">
                    <span>{formatMinutes(slot.startMinute)}</span>
                    <button
                      type="button"
                      className="time-pill__notify"
                      onClick={() =>
                        onJoinWaitlist({
                          dayDate: selectedDay,
                          dayLabel: selectedDayLabel,
                          startMinute: slot.startMinute,
                          endMinute: slot.endMinute,
                        })
                      }
                    >
                      Avise-me
                    </button>
                  </div>
                )
              }

              // pendingSlot é sempre limpo ao trocar de dia/duração, então só precisa comparar o horário.
              const isPending = pendingSlot?.startMinute === slot.startMinute
              const isLowestPrice = hasPriceVariation && slot.price === lowestPrice

              return (
                <button
                  key={slot.startMinute}
                  type="button"
                  className={`time-pill${isPending ? ' time-pill--active' : ''}`}
                  aria-pressed={isPending}
                  onClick={() =>
                    onPick({
                      dayDate: selectedDay,
                      dayLabel: selectedDayLabel,
                      startMinute: slot.startMinute,
                      endMinute: slot.endMinute,
                      price: slot.price,
                    })
                  }
                >
                  <span className="time-pill__time">
                    {isPending && <span className="time-pill__check" aria-hidden="true">✓ </span>}
                    {formatMinutes(slot.startMinute)}–{formatMinutes(slot.endMinute)}
                  </span>
                  <span className={`time-pill__price${isLowestPrice ? ' time-pill__price--lowest' : ''}`}>
                    {formatSlotPrice(slot.price)}
                  </span>
                </button>
              )
            })}
          </div>
          {canToggle && (
            <button type="button" className="booking-section__toggle" aria-expanded={showAllStarts} onClick={() => setShowAllStarts((open) => !open)}>
              {showAllStarts ? 'Mostrar só os horários cheios' : `Mostrar todos os horários (+${hiddenCount})`}
            </button>
          )}
        </>
      )}
    </section>
  )
}
