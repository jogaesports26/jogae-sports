import { useState, type FormEvent } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router-dom'
import PasswordInput from '../../shared/components/PasswordInput'
import { login, PlatformError, platformToken, savePlatformToken, verify } from './api'

export default function LoginScreen() {
  const navigate = useNavigate()
  const notice = (useLocation().state as { notice?: string } | null)?.notice
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [challenge, setChallenge] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  if (platformToken()) return <Navigate to="/plataforma/visao-geral" replace />

  async function submit(event: FormEvent, action: () => Promise<void>) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      await action()
    } catch (err) {
      // Comprovante vencido: volta ao primeiro passo.
      if (err instanceof PlatformError && err.message === 'Sessão expirada') {
        restart()
        setError('O tempo para digitar o código acabou. Entre de novo.')
      } else {
        setError(err instanceof Error ? err.message : 'Não foi possível entrar.')
        setCode('')
      }
    } finally {
      setBusy(false)
    }
  }

  function restart() {
    setChallenge('')
    setCode('')
    setPassword('')
  }

  const sendPassword = async () => {
    const result = await login(username, password)
    setChallenge(result.challengeToken)
  }
  const sendCode = async () => {
    const result = await verify(challenge, code)
    savePlatformToken(result.accessToken)
    navigate('/plataforma/visao-geral', { replace: true })
  }

  return (
    <main className="plataforma plataforma--entry">
      <div className="plataforma-login card">
        <p className="plataforma-brand">
          Jogaê <small>Plataforma · acesso do administrador</small>
        </p>
        {notice && !error && <p className="plataforma-notice" role="status">{notice}</p>}

        {!challenge ? (
          <form key="senha" onSubmit={(event) => submit(event, sendPassword)}>
            <h1>Entrar</h1>
            <label className="field">
              Usuário
              <input className="input" type="text" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={60} required autoFocus value={username} onChange={(e) => setUsername(e.target.value)} />
            </label>
            <label className="field">
              Senha
              <PasswordInput className="input" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            {error && <p className="plataforma-error" role="alert">{error}</p>}
            <button type="submit" className="btn btn--primary btn--full" disabled={busy}>
              {busy ? 'Conferindo...' : 'Continuar'}
            </button>
          </form>
        ) : (
          <form key="codigo" onSubmit={(event) => submit(event, sendCode)}>
            <h1>Código de verificação</h1>
            <p className="plataforma-muted">Digite os 6 números do aplicativo autenticador do seu celular.</p>
            <label className="field">
              Código
              <input
                className="input plataforma-code"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="\d{6}"
                maxLength={6}
                required
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              />
            </label>
            {error && <p className="plataforma-error" role="alert">{error}</p>}
            <button type="submit" className="btn btn--primary btn--full" disabled={busy || code.length !== 6}>
              {busy ? 'Conferindo...' : 'Entrar'}
            </button>
            <button type="button" className="btn btn--ghost btn--full" onClick={() => { restart(); setError('') }}>
              Voltar
            </button>
          </form>
        )}
        <p className="plataforma-muted plataforma-login__foot">
          Não há cadastro nem recuperação por aqui: o acesso é criado e redefinido no servidor. Várias tentativas erradas
          bloqueiam a conta por um tempo.
        </p>
      </div>
    </main>
  )
}
