import { useEffect, useRef, useState } from 'react'
import type { AgendaResponse } from '../../agenda/reservations'
import { addDays, toDateInputValue } from '../../agenda/weekGrid'
import { fetchCourtReviews, fetchPublicAgenda, fetchPublicCourt } from '../../player/player'
import type { CourtReview, PublicCourt } from '../../player/player'
import { startTimes } from './daySlots'

/**
 * Quadra, agenda e avaliações da página pública. Na primeira carga, se hoje não tiver horário
 * livre, avisa qual é o primeiro dia que tem.
 */
export function usePublicCourt(courtId: string | undefined, onFirstFreeDay: (index: number) => void) {
  const [court, setCourt] = useState<PublicCourt | null>(null)
  const [agenda, setAgenda] = useState<AgendaResponse | null>(null)
  const [reviews, setReviews] = useState<CourtReview[]>([])
  const [error, setError] = useState('')
  const pickedDayRef = useRef(false)

  async function load() {
    if (!courtId) return
    try {
      const today = new Date()
      today.setHours(0, 0, 0, 0)
      const [courtData, agendaData, reviewsData] = await Promise.all([
        fetchPublicCourt(courtId),
        fetchPublicAgenda(courtId, toDateInputValue(today)),
        fetchCourtReviews(courtId).catch(() => []),
      ])
      setCourt(courtData)
      setAgenda(agendaData)
      setReviews(reviewsData)

      if (!pickedDayRef.current) {
        pickedDayRef.current = true
        for (let i = 0; i < 7; i++) {
          const day = addDays(today, i)
          const starts = startTimes(
            { court: courtData, agenda: agendaData },
            day,
            courtData.minBookingMinutes,
            new Date(),
          )
          if (starts.length > 0) {
            if (i !== 0) onFirstFreeDay(i)
            break
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar a quadra')
    }
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [courtId])

  return { court, agenda, reviews, error, reload: load }
}
