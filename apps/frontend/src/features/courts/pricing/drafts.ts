import type { PriceRule, RecurringMaintenanceBlock } from '../courts'

export interface PriceRuleDraft {
  dayOfWeek: number
  startTime: string
  endTime: string
  price: string
}

export interface BlockDraft {
  dayOfWeek: number
  startTime: string
  endTime: string
  reason: string
}

export const STEP_OPTIONS = [15, 30, 45, 60, 90, 120]
export const MAX_DURATION_OPTIONS = [60, 90, 120, 150, 180, 240, 300, 360, 480]
export const MAX_GENERATED_SLOTS = 300

export function minutesToTime(minutes: number) {
  const hours = Math.floor(minutes / 60).toString().padStart(2, '0')
  const mins = (minutes % 60).toString().padStart(2, '0')
  return `${hours}:${mins}`
}

export function timeToMinutes(time: string) {
  const [hours, mins] = time.split(':').map(Number)
  return hours * 60 + mins
}

export function toDraft(rule: PriceRule): PriceRuleDraft {
  return {
    dayOfWeek: rule.dayOfWeek,
    startTime: minutesToTime(rule.startMinute),
    endTime: minutesToTime(rule.endMinute),
    price: rule.pricePerHour,
  }
}

export function toBlockDraft(block: RecurringMaintenanceBlock): BlockDraft {
  return {
    dayOfWeek: block.dayOfWeek,
    startTime: minutesToTime(block.startMinute),
    endTime: minutesToTime(block.endMinute),
    reason: block.reason ?? '',
  }
}

export function generateSlots(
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

export interface GeneratorInput {
  days: Set<number>
  openTime: string
  closeTime: string
  stepMinutes: number
  price: string
}

/** Por que o gerador não pode rodar com esses dados; null quando está tudo certo. */
export function generatorError({ days, openTime, closeTime, stepMinutes, price }: GeneratorInput): string | null {
  if (days.size === 0) return 'Selecione pelo menos um dia da semana'

  const openMinute = timeToMinutes(openTime)
  const closeMinute = timeToMinutes(closeTime)
  if (closeMinute <= openMinute) return 'O horário de fechamento deve ser depois do de abertura'

  if (!price || Number(price) <= 0) return 'Informe um preço por hora válido'

  const slotsPerDay = Math.floor((closeMinute - openMinute) / stepMinutes)
  if (slotsPerDay * days.size > MAX_GENERATED_SLOTS) {
    return 'Isso geraria horários demais de uma vez — tente um passo maior ou um intervalo menor'
  }
  return null
}
