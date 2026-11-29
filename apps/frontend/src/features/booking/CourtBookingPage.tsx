import { useEffect, useRef, useState } from 'react'
import type { UIEvent } from 'react'
import { Link, useOutletContext, useParams } from 'react-router-dom'
import { fetchCourtReviews, fetchPublicAgenda, fetchPublicCourt } from '../player/player'
import type { AgendaResponse } from '../agenda/reservations'
import type { CourtReview, PublicCourt } from '../player/player'
import { SPORT_OPTIONS, SURFACE_OPTIONS } from '../courts/courts'
import {
  addDays,
  findOccupant,
  formatDuration,
  formatMinutes,
  getAvailableStartTimes,
  isSlotInPast,
  getDayStepGrid,
  sumPriceForRange,
  toDateInputValue,
  WEEKDAY_SHORT,
} from '../agenda/weekGrid'
import { photoSrcSet, PHOTO_SIZES } from '../../shared/lib/images'
import SportIcon from '../../shared/components/SportIcon'
import BookingFlowModal from './BookingFlowModal'
import WaitlistJoinModal from './WaitlistJoinModal'
import HeartToggle from '../../shared/components/HeartToggle'
import { groupFullHours } from '../agenda/slotGrouping'
import { shareOrCopy } from '../../shared/lib/share'
import { showToast } from '../../shared/lib/toast'
import { useDocumentTitle } from '../../shared/hooks/useDocumentTitle'
import './CourtBookingPage.css'
import DirectionsButton from '../../shared/components/DirectionsButton'
import WeatherCard from '../storefront/WeatherCard'

const sportLabel = (value: string) => SPORT_OPTIONS.find((option) => option.value === value)?.label ?? value
const surfaceLabel = (value: string) =>
  SURFACE_OPTIONS.find((option) => option.value === value)?.label ?? value

const DURATION_CHOICES = [30, 45, 60, 90, 120, 150, 180, 240]

type Period = 'manha' | 'tarde' | 'noite'

const PERIODS: { key: Period; label: string }[] = [
  { key: 'manha', label: 'Manhã' },
  { key: 'tarde', label: 'Tarde' },
  { key: 'noite', label: 'Noite' },
]

function periodOf(minute: number): Period {
  if (minute < 12 * 60) return 'manha'
  if (minute < 18 * 60) return 'tarde'
  return 'noite'
}

function formatDayLabel(day: Date) {
  const dd = String(day.getDate()).padStart(2, '0')
  const mm = String(day.getMonth() + 1).padStart(2, '0')
  return `${WEEKDAY_SHORT[day.getDay()]}, ${dd}/${mm}/${day.getFullYear()}`
}

function PinIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="12" cy="10" r="2.3" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  )
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 15V4m0 0L8 8m4-4 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 12v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  )
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

interface PendingSlot {
  dayDate: Date
  dayLabel: string
  startMinute: number
  endMinute: number
  price: number
}

type SlotView =
  | { kind: 'taken'; startMinute: number; endMinute: number }
  | { kind: 'available'; startMinute: number; endMinute: number; price: number }

function formatSlotPrice(price: number) {
  return Number.isInteger(price) ? `R$ ${price}` : `R$ ${price.toFixed(2).replace('.', ',')}`
}

interface WaitlistSlot {
  dayDate: Date
  dayLabel: string
  startMinute: number
  endMinute: number
}

export default function CourtBookingPage() {
  const { courtId, slug } = useParams<{ courtId: string; slug: string }>()
  const { basePath } = useOutletContext<{ basePath: string }>()
  const [court, setCourt] = useState<PublicCourt | null>(null)
  const [agenda, setAgenda] = useState<AgendaResponse | null>(null)
  const [reviews, setReviews] = useState<CourtReview[]>([])
  const [error, setError] = useState('')
  const [selectedDayIndex, setSelectedDayIndex] = useState(0)
  const [selectedDuration, setSelectedDuration] = useState<number | null>(null)
  const [pendingSlot, setPendingSlot] = useState<PendingSlot | null>(null)
  const [selectedSlot, setSelectedSlot] = useState<PendingSlot | null>(null)
  const [waitlistSlot, setWaitlistSlot] = useState<WaitlistSlot | null>(null)
  const [period, setPeriod] = useState<Period | null>(null)
  const [showAllStarts, setShowAllStarts] = useState(false)
  const [photoIndex, setPhotoIndex] = useState(0)
  const carouselRef = useRef<HTMLDivElement>(null)
  const [amenitiesOpen, setAmenitiesOpen] = useState(false)
  const pickedDayRef = useRef(false)
  // "Agora" da tela: atualiza a cada minuto para sumirem os horários que já começaram, sem recarregar a página.
  const [now, setNow] = useState(() => new Date())

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(id)
  }, [])

  useDocumentTitle(
    court ? `${court.name}${court.owner.establishmentName ? ` · ${court.owner.establishmentName}` : ''}` : null,
  )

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
          const starts = getAvailableStartTimes(
            day.getDay(),
            courtData.minBookingMinutes,
            courtData.bookingStepMinutes,
            agendaData.priceRules,
            day,
            agendaData.reservations,
            agendaData.maintenanceBlocks,
            agendaData.recurringMaintenanceBlocks,
            new Date(),
          )
          if (starts.length > 0) {
            if (i !== 0) setSelectedDayIndex(i)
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

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i))
  const selectedDay = days[selectedDayIndex]
  const selectedDayOfWeek = selectedDay.getDay()
  const selectedDayLabel = formatDayLabel(selectedDay)

  const dayGrid = getDayStepGrid(selectedDayOfWeek, court.bookingStepMinutes, agenda.priceRules)

  const durationOptions = [...new Set([court.minBookingMinutes, ...DURATION_CHOICES])]
    .filter((d) => d >= court.minBookingMinutes && (court.maxBookingMinutes == null || d <= court.maxBookingMinutes))
    .sort((a, b) => a - b)
  const duration =
    selectedDuration !== null && durationOptions.includes(selectedDuration) ? selectedDuration : court.minBookingMinutes

  const availableStarts = new Set(
    getAvailableStartTimes(
      selectedDayOfWeek,
      duration,
      court.bookingStepMinutes,
      agenda.priceRules,
      selectedDay,
      agenda.reservations,
      agenda.maintenanceBlocks,
      agenda.recurringMaintenanceBlocks,
      now,
    ),
  )

  const slots: SlotView[] = dayGrid.flatMap((cellStart): SlotView[] => {
    const cellEnd = cellStart + court.bookingStepMinutes
    // Horário que já começou não é oferecido, nem como "ocupado" com fila de espera.
    if (isSlotInPast(selectedDay, cellStart, now)) return []
    const occupant = findOccupant(
      selectedDay,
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
    const price = sumPriceForRange(selectedDayOfWeek, cellStart, endMinute, agenda.priceRules) ?? 0
    return [{ kind: 'available', startMinute: cellStart, endMinute, price }]
  })
  const availablePrices = slots.flatMap((slot) => (slot.kind === 'available' ? [slot.price] : []))
  const lowestPrice = availablePrices.length > 0 ? Math.min(...availablePrices) : null
  const hasPriceVariation = lowestPrice !== null && Math.max(...availablePrices) > lowestPrice

  const dayStartsCount = (index: number) => {
    const day = days[index]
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
    ).length
  }
  const suggestedDayIndex = [
    ...days.map((_, index) => index).filter((index) => index > selectedDayIndex),
    ...days.map((_, index) => index).filter((index) => index < selectedDayIndex),
  ].find((index) => dayStartsCount(index) > 0)
  const suggestionButton =
    suggestedDayIndex !== undefined ? (
      <button type="button" className="btn btn--outline btn--sm booking-section__suggestion" onClick={() => selectDay(suggestedDayIndex)}>
        Ver {formatDayLabel(days[suggestedDayIndex])} · {dayStartsCount(suggestedDayIndex)}{' '}
        {dayStartsCount(suggestedDayIndex) === 1 ? 'horário livre' : 'horários livres'}
      </button>
    ) : (
      <p className="booking-section__empty">Sem horários livres nos próximos 7 dias. Fale com o local pra combinar.</p>
    )

  // Horários de 30 em 30 min: a lista começa só com os da hora cheia (o escolhido nunca some); "ver todos" mostra o resto.
  const { listed, hiddenCount, canToggle } = groupFullHours(
    slots,
    court.bookingStepMinutes,
    showAllStarts,
    (slot) => pendingSlot?.startMinute === slot.startMinute,
  )
  const periodsWithSlots = PERIODS.filter((item) => listed.some((slot) => periodOf(slot.startMinute) === item.key))
  const activePeriod =
    period && periodsWithSlots.some((item) => item.key === period) ? period : (periodsWithSlots[0]?.key ?? null)
  const visibleSlots = periodsWithSlots.length > 1 ? listed.filter((slot) => periodOf(slot.startMinute) === activePeriod) : listed
  const availableCountByPeriod = (key: Period) =>
    listed.filter((slot) => slot.kind === 'available' && periodOf(slot.startMinute) === key).length

  const amenities = [
    surfaceLabel(court.surfaceType),
    ...(court.hasLighting ? ['Iluminação'] : []),
    `Reserva mínima de ${formatDuration(court.minBookingMinutes)}`,
    ...(court.maxBookingMinutes != null ? [`Até ${formatDuration(court.maxBookingMinutes)} por reserva`] : []),
    'Cancelamento até 2h antes',
  ]
  const visibleAmenities = amenitiesOpen ? amenities : amenities.slice(0, 4)
  const allPrices = agenda.priceRules.map((rule) => Number(rule.pricePerHour))
  const fromPrice = allPrices.length > 0 ? Math.min(...allPrices) : null
  // "a partir de" só quando existe algum horário mais caro; com um preço só, é só o preço.
  const priceVaries = fromPrice !== null && Math.max(...allPrices) > fromPrice

  const photos = court.photoUrls
  const establishmentName = court.owner.establishmentName

  function selectDay(index: number) {
    setSelectedDayIndex(index)
    setPendingSlot(null)
  }

  function selectDuration(minutes: number) {
    setSelectedDuration(minutes)
    setPendingSlot(null)
  }

  function scrollCarousel(direction: -1 | 1) {
    const el = carouselRef.current
    if (el) el.scrollBy({ left: direction * el.clientWidth, behavior: 'smooth' })
  }

  function handleCarouselScroll(event: UIEvent<HTMLDivElement>) {
    const el = event.currentTarget
    setPhotoIndex(Math.round(el.scrollLeft / Math.max(el.clientWidth, 1)))
  }

  async function handleShare() {
    const result = await shareOrCopy({
      title: court!.name,
      text: `Olha essa quadra: ${court!.name}`,
      url: `${window.location.origin}${basePath}/${court!.id}`,
    })
    if (result === 'copied') showToast('Link copiado!', 'success')
    if (result === 'failed') showToast('Não deu pra compartilhar. Copie o link da barra de endereço.', 'error')
  }

  function confirmPendingSlot() {
    if (!pendingSlot) return
    // Ficou parado na tela e o horário começou nesse meio tempo: avisa em vez de levar a pessoa até o código por SMS.
    if (isSlotInPast(pendingSlot.dayDate, pendingSlot.startMinute, new Date())) {
      setPendingSlot(null)
      setNow(new Date())
      showToast('Esse horário já começou. Escolha outro.', 'error')
      return
    }
    setSelectedSlot(pendingSlot)
  }

  return (
    <div className="booking-page">
      <div className="booking-layout">
      <div className="booking-layout__hero booking-hero">
        <div className="booking-hero__media">
          {photos.length > 0 ? (
            <div
              ref={carouselRef}
              className="booking-hero__carousel"
              role="region"
              aria-roledescription="carrossel"
              aria-label={`Fotos de ${court.name}`}
              tabIndex={photos.length > 1 ? 0 : undefined}
              onScroll={handleCarouselScroll}
            >
              {photos.map((photo, index) => (
                <img
                  key={`${index}-${photo.slice(-16)}`}
                  src={photo}
                  srcSet={photoSrcSet(photo)}
                  sizes={PHOTO_SIZES}
                  alt={`${court.name} — foto ${index + 1} de ${photos.length}`}
                  loading={index === 0 ? 'eager' : 'lazy'}
                  decoding="async"
                  className="booking-hero__photo"
                />
              ))}
            </div>
          ) : (
            <div className="booking-hero__fallback"><SportIcon sport={court.sport} /></div>
          )}
          <div className="booking-hero__scrim" />
          <Link to={basePath} className="booking-hero__back" aria-label="Voltar pra lojinha">
            ←
          </Link>
          <HeartToggle courtId={court.id} className="booking-hero__favorite" />
          <button type="button" className="booking-hero__share" onClick={handleShare} aria-label="Compartilhar quadra">
            <ShareIcon />
          </button>
          {photos.length > 1 && (
            <>
              <button
                type="button"
                className="booking-hero__nav booking-hero__nav--prev"
                aria-label="Foto anterior"
                disabled={photoIndex === 0}
                onClick={() => scrollCarousel(-1)}
              >
                ‹
              </button>
              <button
                type="button"
                className="booking-hero__nav booking-hero__nav--next"
                aria-label="Próxima foto"
                disabled={photoIndex >= photos.length - 1}
                onClick={() => scrollCarousel(1)}
              >
                ›
              </button>
              <p className="sr-only" aria-live="polite">
                Foto {photoIndex + 1} de {photos.length}
              </p>
            </>
          )}
          {photos.length > 1 && (
            <div className="booking-hero__dots" aria-hidden="true">
              {photos.map((_, index) => (
                <span key={index} className={`booking-hero__dot${index === photoIndex ? ' booking-hero__dot--active' : ''}`} />
              ))}
            </div>
          )}
        </div>

        <div className="booking-sheet">
          <h1>{court.name}</h1>
          <div className="booking-sheet__meta">
            {(court.owner.establishmentAddress || establishmentName) && (
              <span className="booking-sheet__place">
                <PinIcon />
                {court.owner.establishmentAddress ?? establishmentName}
              </span>
            )}
            {court.reviewCount > 0 && (
              <span className="booking-sheet__rating">
                ★ {court.averageRating?.toFixed(1)}
                {' · '}
                <a href="#avaliacoes">
                  {court.reviewCount} {court.reviewCount === 1 ? 'avaliação' : 'avaliações'}
                </a>
              </span>
            )}
          </div>
          {establishmentName && <p className="booking-hero__establishment">{establishmentName}</p>}

          <div className="booking-hero__tags">
            <span className="pill pill--info">{sportLabel(court.sport)}</span>
            <span className="pill pill--neutral">{surfaceLabel(court.surfaceType)}</span>
            {court.hasLighting && <span className="pill pill--neutral">Com iluminação</span>}
          </div>

          <div className="booking-sheet__bottom">
          {fromPrice !== null && (
            <p className="booking-sheet__price">
              {priceVaries && <span className="booking-sheet__price-label">a partir de</span>}
              <strong>{formatSlotPrice(fromPrice)}</strong>
              <span className="booking-sheet__price-label">por hora</span>
            </p>
          )}
            <DirectionsButton address={court.owner.establishmentAddress} />
          </div>

          <ul className="booking-amenities">
            {visibleAmenities.map((item) => (
              <li key={item}>
                <CheckIcon />
                {item}
              </li>
            ))}
          </ul>
          {amenities.length > 4 && (
            <button type="button" className="booking-sheet__more" onClick={() => setAmenitiesOpen((open) => !open)}>
              {amenitiesOpen ? 'Ver menos' : 'Ver mais'}
            </button>
          )}
        </div>
      </div>

      <div className="booking-layout__main">
      <section className="booking-section">
        <h2 className="booking-section__title">Escolha o dia</h2>
        <div className="day-pills">
          {days.map((day, index) => {
            const dayOfWeek = day.getDay()
            const active = index === selectedDayIndex
            return (
              <button
                key={day.toISOString()}
                type="button"
                className={`day-pill${active ? ' day-pill--active' : ''}`}
                onClick={() => selectDay(index)}
                aria-pressed={active}
              >
                <span className="day-pill__weekday">{WEEKDAY_SHORT[dayOfWeek]}</span>
                <span className="day-pill__number">{day.getDate()}</span>
              </button>
            )
          })}
        </div>
      </section>

      {durationOptions.length > 1 && (
        <section className="booking-section">
          <h2 className="booking-section__title">Quanto tempo você quer jogar?</h2>
          <div className="duration-pills">
            {durationOptions.map((minutes) => (
              <button
                key={minutes}
                type="button"
                className={`duration-pill${duration === minutes ? ' duration-pill--active' : ''}`}
                onClick={() => selectDuration(minutes)}
                aria-pressed={duration === minutes}
              >
                {formatDuration(minutes)}
              </button>
            ))}
          </div>
        </section>
      )}

      <WeatherCard date={toDateInputValue(selectedDay)} />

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
                          setWaitlistSlot({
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
                      setPendingSlot({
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

      {/* No celular o resumo da quadra sobe e as comodidades descem para depois do horário: dia e horário ficam perto do topo. */}
      {amenities.length > 0 && (
        <section className="booking-section booking-section--amenities-mobile" aria-label="O que tem na quadra">
          <h2 className="booking-section__title">O que tem aqui</h2>
          <ul className="booking-amenities">
            {amenities.map((item) => (
              <li key={item}>
                <CheckIcon />
                {item}
              </li>
            ))}
          </ul>
        </section>
      )}

      {pendingSlot && (
        <div className="booking-summary-bar">
          <div className="booking-summary-bar__info">
            <strong>
              {pendingSlot.dayLabel} · {formatMinutes(pendingSlot.startMinute)}–{formatMinutes(pendingSlot.endMinute)}
            </strong>
            <span>R$ {pendingSlot.price.toFixed(2).replace('.', ',')}</span>
          </div>
          <button type="button" className="btn btn--primary" onClick={confirmPendingSlot}>
            Reservar agora
          </button>
        </div>
      )}

      </div>

      {reviews.length > 0 && (
        <section id="avaliacoes" className="booking-section booking-page__reviews booking-layout__reviews">
          <h2 className="booking-section__title">O que os clientes acharam</h2>
          <div className="booking-page__reviews-list">
            {reviews.map((review) => (
              <div className="booking-review" key={review.id}>
                <div className="booking-review__header">
                  <span className="booking-review__stars">{'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</span>
                  <span className="booking-review__author">{review.player.name ?? 'Jogador'}</span>
                </div>
                {review.comment && <p className="booking-review__comment">{review.comment}</p>}
                {review.ownerReply && (
                  <div className="booking-review__reply">
                    <span className="booking-review__reply-label">Resposta do estabelecimento</span>
                    <p>{review.ownerReply}</p>
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      )}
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
            load()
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
