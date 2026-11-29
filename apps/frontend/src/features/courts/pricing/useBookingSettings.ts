import { useState } from 'react'
import { useSaveStatus } from '../../../shared/hooks/useSaveStatus'
import { SessionExpiredError } from '../../../shared/lib/api'
import { updateCourt } from '../courts'
import type { Court } from '../courts'
import { STEP_OPTIONS } from './drafts'
import type { BlockContext } from './blockContext'

/**
 * Regras de reserva da quadra. A "duração do horário" do gerador (`genStep`) é só o valor
 * inicial do gerador: vai junto no próximo salvamento destas regras.
 */
export function useBookingSettings(court: Court, { setError, reloadCourt, onSessionExpired }: BlockContext) {
  const [genStep, setGenStep] = useState(STEP_OPTIONS.includes(court.slotStepMinutes) ? court.slotStepMinutes : 60)
  const status = useSaveStatus()
  const [minBookingMinutes, setMinBookingMinutes] = useState(court.minBookingMinutes)
  const [maxBookingMinutes, setMaxBookingMinutes] = useState(court.maxBookingMinutes)
  const [bookingStepMinutes, setBookingStepMinutes] = useState(
    STEP_OPTIONS.includes(court.bookingStepMinutes) ? court.bookingStepMinutes : 30,
  )
  const now = JSON.stringify({ minBookingMinutes, maxBookingMinutes, bookingStepMinutes })
  const [baseline, setBaseline] = useState(() =>
    JSON.stringify({
      minBookingMinutes: court.minBookingMinutes,
      maxBookingMinutes: court.maxBookingMinutes,
      bookingStepMinutes: STEP_OPTIONS.includes(court.bookingStepMinutes) ? court.bookingStepMinutes : 30,
    }),
  )

  async function save() {
    setError('')
    const ok = await status.run(async () => {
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
      setBaseline(now)
      reloadCourt()
    }
  }

  return {
    genStep,
    setGenStep,
    minBookingMinutes,
    setMinBookingMinutes,
    maxBookingMinutes,
    setMaxBookingMinutes,
    bookingStepMinutes,
    setBookingStepMinutes,
    status,
    dirty: now !== baseline,
    save,
  }
}
