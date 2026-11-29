import { useState } from 'react'
import { useUnsavedChangesGuard } from '../../shared/hooks/useUnsavedChangesGuard'
import { useCourtDetailContext } from './CourtDetailLayout'
import BookingSettingsForm from './pricing/BookingSettingsForm'
import PriceRulesEditor from './pricing/PriceRulesEditor'
import RecurringBlocksEditor from './pricing/RecurringBlocksEditor'
import SlotGenerator from './pricing/SlotGenerator'
import { useBookingSettings } from './pricing/useBookingSettings'
import { usePriceRules } from './pricing/usePriceRules'
import { useRecurringBlocks } from './pricing/useRecurringBlocks'
import './CourtPricingPage.css'

/** Preços, regras de reserva e bloqueios recorrentes de uma quadra. Cada bloco salva sozinho. */
export default function CourtPricingPage() {
  const { court, reloadCourt, onSessionExpired } = useCourtDetailContext()
  const [error, setError] = useState('')
  const context = { setError, reloadCourt, onSessionExpired }
  const prices = usePriceRules(court, context)
  const recurring = useRecurringBlocks(court, context)
  const settings = useBookingSettings(court, context)
  useUnsavedChangesGuard(prices.dirty || recurring.dirty || settings.dirty)

  return (
    <div className="court-pricing-page">
      {error && <p className="court-pricing-page__error" role="alert">{error}</p>}

      {(prices.dirty || recurring.dirty || settings.dirty) && (
        <p className="court-pricing-page__summary" role="status">
          <strong>Falta salvar:</strong>{' '}
          {[
            settings.dirty && <a key="s" href="#regras-de-reserva">regras de reserva</a>,
            prices.dirty && <a key="p" href="#precos-por-horario">preços</a>,
            recurring.dirty && <a key="b" href="#bloqueios-recorrentes">bloqueios recorrentes</a>,
          ]
            .filter(Boolean)
            .flatMap((item, index) => (index === 0 ? [item] : [', ', item]))}
          . Cada bloco tem o seu botão de salvar.
        </p>
      )}

      <div className="court-pricing-page__grid">
        <section className="court-pricing-page__section">
          <SlotGenerator
            stepMinutes={settings.genStep}
            onStepChange={settings.setGenStep}
            generated={prices.generated}
            onGenerate={prices.applyGenerated}
          />
          <BookingSettingsForm settings={settings} />
        </section>

        <PriceRulesEditor prices={prices} />
        <RecurringBlocksEditor recurring={recurring} />
      </div>
    </div>
  )
}
