export default function PendingChip({ dirty }: { dirty: boolean }) {
  if (!dirty) return null
  return (
    <span className="court-pricing-page__pending">
      <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path d="M8 4.5v4M8 11.5v.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <circle cx="8" cy="8" r="6.2" stroke="currentColor" strokeWidth="1.4" />
      </svg>
      Alterações não salvas
    </span>
  )
}
