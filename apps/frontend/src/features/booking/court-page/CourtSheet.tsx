import { useState } from 'react'
import DirectionsButton from '../../../shared/components/DirectionsButton'
import type { AgendaResponse } from '../../agenda/reservations'
import type { PublicCourt } from '../../player/player'
import AmenityList from './AmenityList'
import { PinIcon } from './icons'
import { formatSlotPrice, sportLabel, surfaceLabel } from './labels'

interface Props {
  court: PublicCourt
  priceRules: AgendaResponse['priceRules']
  amenities: string[]
}

/** Nome, endereço, avaliação, preço inicial e o que a quadra oferece. */
export default function CourtSheet({ court, priceRules, amenities }: Props) {
  const [amenitiesOpen, setAmenitiesOpen] = useState(false)
  const visibleAmenities = amenitiesOpen ? amenities : amenities.slice(0, 4)
  const allPrices = priceRules.map((rule) => Number(rule.pricePerHour))
  const fromPrice = allPrices.length > 0 ? Math.min(...allPrices) : null
  // "a partir de" só quando existe algum horário mais caro; com um preço só, é só o preço.
  const priceVaries = fromPrice !== null && Math.max(...allPrices) > fromPrice
  const establishmentName = court.owner.establishmentName

  return (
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

      <AmenityList items={visibleAmenities} />
      {amenities.length > 4 && (
        <button type="button" className="booking-sheet__more" onClick={() => setAmenitiesOpen((open) => !open)}>
          {amenitiesOpen ? 'Ver menos' : 'Ver mais'}
        </button>
      )}
    </div>
  )
}
