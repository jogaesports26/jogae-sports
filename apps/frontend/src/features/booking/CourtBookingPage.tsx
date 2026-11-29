import { useState } from 'react'
import { Link, useOutletContext, useParams } from 'react-router-dom'
import { useDocumentTitle } from '../../shared/hooks/useDocumentTitle'
import { showToast } from '../../shared/lib/toast'
import { addDays, getDayStepGrid, isSlotInPast, toDateInputValue } from '../agenda/weekGrid'
import WeatherCard from '../storefront/WeatherCard'
import BookingFlowModal from './BookingFlowModal'
import AmenityList from './court-page/AmenityList'
import BookingSummaryBar from './court-page/BookingSummaryBar'
import CourtPhotos from './court-page/CourtPhotos'
import CourtReviews from './court-page/CourtReviews'
import CourtSheet from './court-page/CourtSheet'
import DayAndDurationPicker from './court-page/DayAndDurationPicker'
import { amenitiesOf, buildSlots, durationOptionsFor, startTimes } from './court-page/daySlots'
import type { PendingSlot, WaitlistSlot } from './court-page/daySlots'
import { sportLabel } from './court-page/labels'
import SlotPicker from './court-page/SlotPicker'
import { useNow } from './court-page/useNow'
import { usePublicCourt } from './court-page/usePublicCourt'
import WaitlistJoinModal from './WaitlistJoinModal'
import './CourtBookingPage.css'

/** Página pública da quadra: escolher dia, duração e horário, e reservar. */
export default function CourtBookingPage() {
  const { courtId, slug } = useParams<{ courtId: string; slug: string }>()
  const { basePath } = useOutletContext<{ basePath: string }>()
  const [selectedDayIndex, setSelectedDayIndex] = useState(0)
  const [selectedDuration, setSelectedDuration] = useState<number | null>(null)
  const [pendingSlot, setPendingSlot] = useState<PendingSlot | null>(null)
  const [selectedSlot, setSelectedSlot] = useState<PendingSlot | null>(null)
  const [waitlistSlot, setWaitlistSlot] = useState<WaitlistSlot | null>(null)
  const { now, refreshNow } = useNow()
  const { court, agenda, reviews, error, reload } = usePublicCourt(courtId, setSelectedDayIndex)

  useDocumentTitle(
    court ? `${court.name}${court.owner.establishmentName ? ` · ${court.owner.establishmentName}` : ''}` : null,
  )

  if (error) {
    return (
      <div className="booking-page__error-card">
        <p>{error}</p>
        <Link to={basePath || '/'} className="btn btn--outline btn--sm">
          {basePath ? 'Voltar pra lojinha' : 'Voltar pro início'}
        </Link>
      </div>
    )
  }
  if (!court || !agenda) {
    return (
      <div className="booking-page" aria-busy="true" aria-label="Carregando a quadra">
        <div className="skeleton booking-skeleton booking-skeleton--hero" />
        <div className="skeleton booking-skeleton booking-skeleton--sheet" />
        <div className="skeleton booking-skeleton booking-skeleton--pills" />
      </div>
    )
  }

  const data = { court, agenda }
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i))
  const selectedDay = days[selectedDayIndex]
  const dayGrid = getDayStepGrid(selectedDay.getDay(), court.bookingStepMinutes, agenda.priceRules)

  const durationOptions = durationOptionsFor(court)
  const duration =
    selectedDuration !== null && durationOptions.includes(selectedDuration) ? selectedDuration : court.minBookingMinutes

  const slots = buildSlots(data, selectedDay, dayGrid, duration, now)
  const amenities = amenitiesOf(court)
  const establishmentName = court.owner.establishmentName

  function selectDay(index: number) {
    setSelectedDayIndex(index)
    setPendingSlot(null)
  }

  function selectDuration(minutes: number) {
    setSelectedDuration(minutes)
    setPendingSlot(null)
  }

  function confirmPendingSlot() {
    if (!pendingSlot) return
    // Ficou parado na tela e o horário começou nesse meio tempo: avisa em vez de levar a pessoa até o código por SMS.
    if (isSlotInPast(pendingSlot.dayDate, pendingSlot.startMinute, new Date())) {
      setPendingSlot(null)
      refreshNow()
      showToast('Esse horário já começou. Escolha outro.', 'error')
      return
    }
    setSelectedSlot(pendingSlot)
  }

  return (
    <div className="booking-page">
      <div className="booking-layout">
      <div className="booking-layout__hero booking-hero">
        <CourtPhotos court={court} basePath={basePath} />
        <CourtSheet court={court} priceRules={agenda.priceRules} amenities={amenities} />
      </div>

      <div className="booking-layout__main">
      <DayAndDurationPicker
        days={days}
        selectedDayIndex={selectedDayIndex}
        onSelectDay={selectDay}
        durationOptions={durationOptions}
        duration={duration}
        onSelectDuration={selectDuration}
      />

      <WeatherCard date={toDateInputValue(selectedDay)} />

      <SlotPicker
        days={days}
        selectedDayIndex={selectedDayIndex}
        onSelectDay={selectDay}
        dayStartsCount={(index) => startTimes(data, days[index], duration, now).length}
        dayGrid={dayGrid}
        slots={slots}
        duration={duration}
        bookingStepMinutes={court.bookingStepMinutes}
        pendingSlot={pendingSlot}
        onPick={setPendingSlot}
        onJoinWaitlist={setWaitlistSlot}
      />

      {/* No celular o resumo da quadra sobe e as comodidades descem para depois do horário: dia e horário ficam perto do topo. */}
      {amenities.length > 0 && (
        <section className="booking-section booking-section--amenities-mobile" aria-label="O que tem na quadra">
          <h2 className="booking-section__title">O que tem aqui</h2>
          <AmenityList items={amenities} />
        </section>
      )}

      {pendingSlot && <BookingSummaryBar slot={pendingSlot} onConfirm={confirmPendingSlot} />}

      </div>

      {reviews.length > 0 && <CourtReviews reviews={reviews} />}
      </div>

      {selectedSlot && courtId && slug && (
        <BookingFlowModal
          courtId={courtId}
          courtName={court.name}
          establishmentName={establishmentName}
          photoUrl={court.photoUrls[0] ?? null}
          sportLabel={sportLabel(court.sport)}
          slug={slug}
          dayLabel={selectedSlot.dayLabel}
          dayDate={selectedSlot.dayDate}
          startMinute={selectedSlot.startMinute}
          endMinute={selectedSlot.endMinute}
          price={selectedSlot.price}
          onClose={() => setSelectedSlot(null)}
          onBooked={() => {
            setPendingSlot(null)
            reload()
          }}
        />
      )}

      {waitlistSlot && courtId && (
        <WaitlistJoinModal
          courtId={courtId}
          courtName={court.name}
          dayLabel={waitlistSlot.dayLabel}
          dayDate={waitlistSlot.dayDate}
          startMinute={waitlistSlot.startMinute}
          endMinute={waitlistSlot.endMinute}
          onClose={() => setWaitlistSlot(null)}
        />
      )}
    </div>
  )
}
