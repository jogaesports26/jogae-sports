import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import PasswordInput from '../../shared/components/PasswordInput'
import { weakPasswordReason } from '../../shared/lib/password'
import { changePassword, clearPlatformToken } from './api'
import { Header } from './parts'
import { usePlatformError } from './useLoad'

const MIN_LENGTH = 12

export default function PasswordScreen() {
  const navigate = useNavigate()
  const toMessage = usePlatformError()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [repeat, setRepeat] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const problem = !next
    ? ''
    : next.length < MIN_LENGTH
      ? `Use pelo menos ${MIN_LENGTH} caracteres.`
      : (weakPasswordReason(next) ?? (repeat && repeat !== next ? 'As duas senhas novas estão diferentes.' : ''))

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await changePassword(current, next)
      clearPlatformToken()
      navigate('/plataforma', { replace: true, state: { notice: 'Senha trocada. Entre com a nova.' } })
    } catch (err) {
      setError(toMessage(err))
      setBusy(false)
    }
  }

  return (
    <>
      <Header title="Minha senha" subtitle="Trocar a senha encerra todas as suas sessões." />
      <form className="card plataforma-form" onSubmit={submit}>
        <label className="field">
          Senha atual
          <PasswordInput className="input" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        </label>
        <label className="field">
          Senha nova
          <PasswordInput className="input" autoComplete="new-password" required aria-describedby="senha-regra" value={next} onChange={(e) => setNext(e.target.value)} />
        </label>
        <label className="field">
          Repita a senha nova
          <PasswordInput className="input" autoComplete="new-password" required value={repeat} onChange={(e) => setRepeat(e.target.value)} />
        </label>
        <p id="senha-regra" className="plataforma-muted" aria-live="polite">
          {problem || `Pelo menos ${MIN_LENGTH} caracteres, sem ser uma senha comum.`}
        </p>
        {error && <p className="plataforma-error" role="alert">{error}</p>}
        <button type="submit" className="btn btn--primary" disabled={busy || !current || !next || repeat !== next || problem !== ''}>
          {busy ? 'Salvando...' : 'Trocar senha'}
        </button>
      </form>
    </>
  )
}
