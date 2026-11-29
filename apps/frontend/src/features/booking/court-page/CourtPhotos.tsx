import { useRef, useState } from 'react'
import type { UIEvent } from 'react'
import { Link } from 'react-router-dom'
import HeartToggle from '../../../shared/components/HeartToggle'
import SportIcon from '../../../shared/components/SportIcon'
import { photoSrcSet, PHOTO_SIZES } from '../../../shared/lib/images'
import { shareOrCopy } from '../../../shared/lib/share'
import { showToast } from '../../../shared/lib/toast'
import type { PublicCourt } from '../../player/player'
import { ShareIcon } from './icons'

/** Topo da página: carrossel de fotos, voltar, favoritar e compartilhar. */
export default function CourtPhotos({ court, basePath }: { court: PublicCourt; basePath: string }) {
  const [photoIndex, setPhotoIndex] = useState(0)
  const carouselRef = useRef<HTMLDivElement>(null)
  const photos = court.photoUrls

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
      title: court.name,
      text: `Olha essa quadra: ${court.name}`,
      url: `${window.location.origin}${basePath}/${court.id}`,
    })
    if (result === 'copied') showToast('Link copiado!', 'success')
    if (result === 'failed') showToast('Não deu pra compartilhar. Copie o link da barra de endereço.', 'error')
  }

  return (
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
  )
}
