import { useState, type FormEvent } from 'react'
import { setClientStatus } from './api'
import { usePlatformError } from './useLoad'

interface Props {
  id: string
  name: string
  suspended: boolean
  onChanged: () => void
}

/** Suspender ou reativar, sempre com confirmação e motivo. */
export default function StatusAction({ id, name, suspended, onChanged }: Props) {
  const toMessage = usePlatformError()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const verb = suspended ? 'Reativar' : 'Suspender'

  async function confirm(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await setClientStatus(id, suspended ? 'activate' : 'suspend', reason)
      setOpen(false)
      setReason('')
      onChanged()
    } catch (err) {
      setError(toMessage(err))
      // Alguém pode ter mudado antes: a ficha volta a mostrar o que vale.
      onChanged()
    } finally {
      setBusy(false)
    }
  }

  if (!open) {
    return (
      <button type="button" className={`btn ${suspended ? 'btn--primary' : 'btn--danger'}`} onClick={() => setOpen(true)}>
        {verb}
      </button>
    )
  }

  return (
    <form className="card plataforma-confirm" aria-label={`${verb} ${name}`} onSubmit={confirm}>
      <h2>{verb} {name}</h2>
      <p>
        {suspended
          ? 'A lojinha volta a receber reservas e a equipe volta a alterar o painel.'
          : 'A equipe passa a só consultar o painel e a lojinha não aceita novas reservas. Nada é apagado.'}
      </p>
      <label className="field">
        Motivo (obrigatório, fica no registro)
        <textarea className="input" required minLength={3} maxLength={300} rows={2} autoFocus value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      {error && <p className="plataforma-error" role="alert">{error}</p>}
      <div className="plataforma-confirm__actions">
        <button type="button" className="btn btn--outline" onClick={() => { setOpen(false); setError('') }}>Cancelar</button>
        <button type="submit" className={`btn ${suspended ? 'btn--primary' : 'btn--danger'}`} disabled={busy || reason.trim().length < 3}>
          {busy ? 'Salvando...' : `Confirmar: ${verb.toLowerCase()}`}
        </button>
      </div>
    </form>
  )
}
