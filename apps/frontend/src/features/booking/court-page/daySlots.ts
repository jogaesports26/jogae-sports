import type { AgendaResponse } from '../../agenda/reservations'
import {
  findOccupant,
  formatDuration,
  getAvailableStartTimes,
  isSlotInPast,
  sumPriceForRange,
} from '../../agenda/weekGrid'
import type { PublicCourt } from '../../player/player'
import { surfaceLabel } from './labels'

const DURATION_CHOICES = [30, 45, 60, 90, 120, 150, 180, 240]

export type Period = 'manha' | 'tarde' | 'noite'

export const PERIODS: { key: Period; label: string }[] = [
  { key: 'manha', label: 'Manhã' },
  { key: 'tarde', label: 'Tarde' },
  { key: 'noite', label: 'Noite' },
]

export function periodOf(minute: number): Period {
  if (minute < 12 * 60) return 'manha'
  if (minute < 18 * 60) return 'tarde'
  return 'noite'
}

export interface PendingSlot {
  dayDate: Date
  dayLabel: string
  startMinute: number
  endMinute: number
  price: number
}

export type SlotView =
  | { kind: 'taken'; startMinute: number; endMinute: number }
  | { kind: 'available'; startMinute: number; endMinute: number; price: number }

export interface WaitlistSlot {
  dayDate: Date
  dayLabel: string
  startMinute: number
  endMinute: number
}

/** Quadra e agenda carregadas: a base de todas as contas do dia. */
export interface CourtDayData {
  court: PublicCourt
  agenda: AgendaResponse
}

export function startTimes({ court, agenda }: CourtDayData, day: Date, duration: number, now: Date) {
  return getAvailableStartTimes(
    day.getDay(),
    duration,
    court.bookingStepMinutes,
    agenda.priceRules,
    day,
    agenda.reservations,
    agenda.maintenanceBlocks,
    agenda.recurringMaintenanceBlocks,
    now,
  )
}

/** Durações que a pessoa pode escolher nesta quadra. */
export function durationOptionsFor(court: PublicCourt) {
  return [...new Set([court.minBookingMinutes, ...DURATION_CHOICES])]
    .filter((d) => d >= court.minBookingMinutes && (court.maxBookingMinutes == null || d <= court.maxBookingMinutes))
    .sort((a, b) => a - b)
}

/** O que aparece na lista de horários do dia: livres (com o preço total) e ocupados (para a fila). */
export function buildSlots(data: CourtDayData, day: Date, dayGrid: number[], duration: number, now: Date): SlotView[] {
  const { court, agenda } = data
  const dayOfWeek = day.getDay()
  const availableStarts = new Set(startTimes(data, day, duration, now))

  return dayGrid.flatMap((cellStart): SlotView[] => {
    const cellEnd = cellStart + court.bookingStepMinutes
    // Horário que já começou não é oferecido, nem como "ocupado" com fila de espera.
    if (isSlotInPast(day, cellStart, now)) return []
    const occupant = findOccupant(
      day,
      cellStart,
      cellEnd,
      agenda.reservations,
      agenda.maintenanceBlocks,
      agenda.recurringMaintenanceBlocks,
    )
    if (occupant?.type === 'reservation') return [{ kind: 'taken', startMinute: cellStart, endMinute: cellEnd }]
    // Só mostra esse início se a duração escolhida couber inteira, sem buraco nem choque, a partir daqui.
    if (occupant || !availableStarts.has(cellStart)) return []
    const endMinute = cellStart + duration
    const price = sumPriceForRange(dayOfWeek, cellStart, endMinute, agenda.priceRules) ?? 0
    return [{ kind: 'available', startMinute: cellStart, endMinute, price }]
  })
}

export function amenitiesOf(court: PublicCourt) {
  return [
    surfaceLabel(court.surfaceType),
    ...(court.hasLighting ? ['Iluminação'] : []),
    `Reserva mínima de ${formatDuration(court.minBookingMinutes)}`,
    ...(court.maxBookingMinutes != null ? [`Até ${formatDuration(court.maxBookingMinutes)} por reserva`] : []),
    'Cancelamento até 2h antes',
  ]
}
