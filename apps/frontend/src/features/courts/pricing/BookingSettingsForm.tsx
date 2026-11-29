import SaveStatus from '../../../shared/panel/SaveStatus'
import { formatDuration } from '../../agenda/weekGrid'
import { MAX_DURATION_OPTIONS, STEP_OPTIONS } from './drafts'
import PendingChip from './PendingChip'
import type { useBookingSettings } from './useBookingSettings'

export default function BookingSettingsForm({ settings }: { settings: ReturnType<typeof useBookingSettings> }) {
  return (
    <div className="court-pricing-page__settings" id="regras-de-reserva">
      <div className="court-pricing-page__section-head">
        <h3>Regras de reserva</h3>
        <PendingChip dirty={settings.dirty} />
      </div>
      <p className="court-pricing-page__hint">
        Essas opções controlam o que o jogador vê na tela de reserva — independente de como
        os preços foram cadastrados acima.
      </p>
      <label className="court-pricing-page__gen-field field field--sm">
        <span>Intervalo entre horários oferecidos</span>
        <select
          className="input input--sm"
          value={settings.bookingStepMinutes}
          onChange={(event) => settings.setBookingStepMinutes(Number(event.target.value))}
        >
          {STEP_OPTIONS.map((step) => (
            <option key={step} value={step}>
              {formatDuration(step)}
            </option>
          ))}
        </select>
      </label>
      <label className="court-pricing-page__gen-field field field--sm">
        <span>Duração mínima de uma reserva</span>
        <select
          className="input input--sm"
          value={settings.minBookingMinutes}
          onChange={(event) => settings.setMinBookingMinutes(Number(event.target.value))}
        >
          {STEP_OPTIONS.map((step) => (
            <option key={step} value={step}>
              {formatDuration(step)}
            </option>
          ))}
        </select>
      </label>
      <label className="court-pricing-page__gen-field field field--sm">
        <span>Duração máxima de uma reserva</span>
        <select
          className="input input--sm"
          value={settings.maxBookingMinutes ?? ''}
          onChange={(event) => settings.setMaxBookingMinutes(event.target.value ? Number(event.target.value) : null)}
        >
          <option value="">Sem limite</option>
          {MAX_DURATION_OPTIONS.map((step) => (
            <option key={step} value={step}>
              {formatDuration(step)}
            </option>
          ))}
        </select>
      </label>
      <div className="court-pricing-page__save-row court-pricing-page__settings-save">
        <button
          type="button"
          className="btn btn--primary btn--sm"
          onClick={settings.save}
          disabled={settings.status.state === 'saving' || !settings.dirty}
        >
          Salvar regras de reserva
        </button>
        <SaveStatus state={settings.status.state} message={settings.status.message} />
      </div>
    </div>
  )
}
