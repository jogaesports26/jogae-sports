import { formatMinutes } from '../../agenda/weekGrid'
import type { PendingSlot } from './daySlots'

/** O horário escolhido e o botão para seguir com a reserva. */
export default function BookingSummaryBar({ slot, onConfirm }: { slot: PendingSlot; onConfirm: () => void }) {
  return (
    <div className="booking-summary-bar">
      <div className="booking-summary-bar__info">
        <strong>
          {slot.dayLabel} · {formatMinutes(slot.startMinute)}–{formatMinutes(slot.endMinute)}
        </strong>
        <span>R$ {slot.price.toFixed(2).replace('.', ',')}</span>
      </div>
      <button type="button" className="btn btn--primary" onClick={onConfirm}>
        Reservar agora
      </button>
    </div>
  )
}
