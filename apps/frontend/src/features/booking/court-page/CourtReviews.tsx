import type { CourtReview } from '../../player/player'

export default function CourtReviews({ reviews }: { reviews: CourtReview[] }) {
  return (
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
  )
}
