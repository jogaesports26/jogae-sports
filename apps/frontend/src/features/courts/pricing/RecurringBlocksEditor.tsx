import SaveStatus from '../../../shared/panel/SaveStatus'
import { WEEKDAY_LABELS } from '../courts'
import PendingChip from './PendingChip'
import type { useRecurringBlocks } from './useRecurringBlocks'

export default function RecurringBlocksEditor({ recurring }: { recurring: ReturnType<typeof useRecurringBlocks> }) {
  return (
    <section className="court-pricing-page__section">
      <div className="court-pricing-page__section-head">
        <h2 id="bloqueios-recorrentes">Bloqueios recorrentes</h2>
        <PendingChip dirty={recurring.dirty} />
      </div>
      <p className="court-pricing-page__hint">
        Horários que ficam sempre indisponíveis nesse dia da semana — por exemplo, manutenção toda
        segunda de manhã. Diferente do bloqueio pontual (na aba Manutenção), esse se repete toda
        semana.
      </p>

      {recurring.blocks.map((block, index) => (
        <div className="court-pricing-page__row" key={index}>
          <select
            className="input input--sm"
            value={block.dayOfWeek}
            aria-label={`Dia da semana do bloqueio ${index + 1}`}
            onChange={(event) => recurring.update(index, { dayOfWeek: Number(event.target.value) })}
          >
            {WEEKDAY_LABELS.map((label, day) => (
              <option key={day} value={day}>
                {label}
              </option>
            ))}
          </select>
          <input
            className="input input--sm"
            type="time"
            aria-label={`Início do bloqueio ${index + 1}`}
            value={block.startTime}
            onChange={(event) => recurring.update(index, { startTime: event.target.value })}
          />
          <span>até</span>
          <input
            className="input input--sm"
            type="time"
            aria-label={`Fim do bloqueio ${index + 1}`}
            value={block.endTime}
            onChange={(event) => recurring.update(index, { endTime: event.target.value })}
          />
          <input
            className="input input--sm"
            type="text"
            placeholder="Motivo (opcional)"
            aria-label={`Motivo do bloqueio ${index + 1}`}
            value={block.reason}
            onChange={(event) => recurring.update(index, { reason: event.target.value })}
          />
          <button
            type="button"
            className="court-pricing-page__remove-row"
            onClick={() => recurring.remove(index)}
            aria-label={`Remover bloqueio ${index + 1}`}
          >
            ×
          </button>
        </div>
      ))}

      <button type="button" className="court-pricing-page__add-row" onClick={recurring.add}>
        + Adicionar bloqueio
      </button>

      <div className="court-pricing-page__save-row">
        <button
          type="button"
          className="btn btn--primary btn--sm"
          onClick={recurring.save}
          disabled={recurring.status.state === 'saving' || !recurring.dirty}
        >
          Salvar bloqueios
        </button>
        <SaveStatus state={recurring.status.state} message={recurring.status.message} />
      </div>
    </section>
  )
}
