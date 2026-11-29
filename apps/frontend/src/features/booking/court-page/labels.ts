import { SPORT_OPTIONS, SURFACE_OPTIONS } from '../../courts/courts'
import { WEEKDAY_SHORT } from '../../agenda/weekGrid'

export const sportLabel = (value: string) => SPORT_OPTIONS.find((option) => option.value === value)?.label ?? value
export const surfaceLabel = (value: string) =>
  SURFACE_OPTIONS.find((option) => option.value === value)?.label ?? value

export function formatDayLabel(day: Date) {
  const dd = String(day.getDate()).padStart(2, '0')
  const mm = String(day.getMonth() + 1).padStart(2, '0')
  return `${WEEKDAY_SHORT[day.getDay()]}, ${dd}/${mm}/${day.getFullYear()}`
}

export function formatSlotPrice(price: number) {
  return Number.isInteger(price) ? `R$ ${price}` : `R$ ${price.toFixed(2).replace('.', ',')}`
}
