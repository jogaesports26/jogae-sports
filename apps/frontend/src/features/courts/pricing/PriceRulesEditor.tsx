import SaveStatus from '../../../shared/panel/SaveStatus'
import { WEEKDAY_LABELS } from '../courts'
import type { PriceRuleDraft } from './drafts'
import PendingChip from './PendingChip'
import type { usePriceRules } from './usePriceRules'

export default function PriceRulesEditor({ prices }: { prices: ReturnType<typeof usePriceRules> }) {
  const rulesByDay = new Map<number, { rule: PriceRuleDraft; index: number }[]>()
  prices.rules.forEach((rule, index) => {
    const list = rulesByDay.get(rule.dayOfWeek) ?? []
    list.push({ rule, index })
    rulesByDay.set(rule.dayOfWeek, list)
  })

  return (
    <section className="court-pricing-page__section">
      <div className="court-pricing-page__section-head">
        <h2 id="precos-por-horario">Preços por horário</h2>
        <PendingChip dirty={prices.dirty} />
      </div>
      <p className="court-pricing-page__hint">
        Defina o valor da hora por dia da semana. Só os horários com uma regra cadastrada ficam
        disponíveis pra reserva. Clique no × de um horário pra desabilitá-lo.
      </p>

      {[...rulesByDay.keys()].sort((a, b) => a - b).map((day) => (
        <div className="court-pricing-page__day-group" key={day}>
          <strong>{WEEKDAY_LABELS[day]}</strong>
          <div className="court-pricing-page__chips">
            {rulesByDay.get(day)!.map(({ rule, index }) => (
              <span className="court-pricing-page__chip" key={index}>
                {rule.startTime}–{rule.endTime} · R$ {rule.price || '0'}
                <button
                  type="button"
                  onClick={() => prices.remove(index)}
                  aria-label={`Remover horário ${rule.startTime}–${rule.endTime} de ${WEEKDAY_LABELS[day]}`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        </div>
      ))}

      {prices.rules.length === 0 && (
        <p className="court-pricing-page__hint">Nenhum horário cadastrado ainda.</p>
      )}

      <details className="court-pricing-page__manual">
        <summary>Adicionar horário manualmente (preço especial, exceção etc.)</summary>
        {prices.rules.map((rule, index) => (
          <div className="court-pricing-page__row" key={index}>
            <select
              className="input input--sm"
              value={rule.dayOfWeek}
              aria-label={`Dia da semana da regra ${index + 1}`}
              onChange={(event) => prices.update(index, { dayOfWeek: Number(event.target.value) })}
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
              aria-label={`Início da regra ${index + 1}`}
              value={rule.startTime}
              onChange={(event) => prices.update(index, { startTime: event.target.value })}
            />
            <span>até</span>
            <input
              className="input input--sm"
              type="time"
              aria-label={`Fim da regra ${index + 1}`}
              value={rule.endTime}
              onChange={(event) => prices.update(index, { endTime: event.target.value })}
            />
            <input
              className="input input--sm"
              type="number"
              min="0"
              step="0.01"
              placeholder="R$/hora"
              aria-label={`Preço por hora da regra ${index + 1}`}
              value={rule.price}
              onChange={(event) => prices.update(index, { price: event.target.value })}
            />
            <button
              type="button"
              className="court-pricing-page__remove-row"
              onClick={() => prices.remove(index)}
              aria-label={`Remover regra ${index + 1}`}
            >
              ×
            </button>
          </div>
        ))}

        <button type="button" className="court-pricing-page__add-row" onClick={prices.add}>
          + Adicionar horário
        </button>
      </details>

      <div className="court-pricing-page__save-row">
        <button
          type="button"
          className="btn btn--primary btn--sm"
          onClick={prices.save}
          disabled={prices.status.state === 'saving' || !prices.dirty}
        >
          Salvar preços
        </button>
        <SaveStatus state={prices.status.state} message={prices.status.message} />
      </div>
    </section>
  )
}
