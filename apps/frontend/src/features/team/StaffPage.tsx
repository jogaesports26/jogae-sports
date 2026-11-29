import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { usePainelContext } from '../panel/PainelLayout'
import PasswordInput from '../../shared/components/PasswordInput'
import PasswordMeter from '../../shared/components/PasswordMeter'
import { SessionExpiredError } from '../../shared/lib/api'
import { createStaff, fetchStaff, updateStaff } from './staff'
import type { StaffMember, StaffPermission, UpdateStaffInput } from './staff'
import './StaffPage.css'

const PERMISSIONS: { value: StaffPermission; label: string; hint: string }[] = [
  { value: 'MANAGE_RESERVATIONS', label: 'Atendente', hint: 'agenda, lançar e cancelar reservas' },
  { value: 'VIEW_ONLY', label: 'Somente visualiza', hint: 'não altera nada' },
  { value: 'ADMIN', label: 'Administrador', hint: 'tudo, inclusive preços, clientes, financeiro e equipe' },
]

export default function StaffPage() {
  const { user, onSessionExpired } = usePainelContext()
  const [staff, setStaff] = useState<StaffMember[] | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [permission, setPermission] = useState<StaffPermission>('MANAGE_RESERVATIONS')
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState('')
  // Erro ao salvar não esconde a lista (o erro de carregamento, sim).
  const [saveError, setSaveError] = useState('')

  function load() {
    fetchStaff()
      .then(setStaff)
      .catch((err) => {
        if (err instanceof SessionExpiredError) {
          onSessionExpired()
          return
        }
        setError(err instanceof Error ? err.message : 'Erro ao carregar os funcionários')
      })
  }

  useEffect(() => {
    load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function handleAdd(event: FormEvent) {
    event.preventDefault()
    setIsSaving(true)
    setError('')
    try {
      await createStaff({ name, email, password, permission })
      setName('')
      setEmail('')
      setPassword('')
      setPermission('MANAGE_RESERVATIONS')
      load()
    } catch (err) {
      if (err instanceof SessionExpiredError) {
        onSessionExpired()
        return
      }
      setError(err instanceof Error ? err.message : 'Não foi possível cadastrar o funcionário')
    } finally {
      setIsSaving(false)
    }
  }

  async function handleChange(member: StaffMember, change: UpdateStaffInput) {
    setSaveError('')
    try {
      const updated = await updateStaff(member.id, change)
      setStaff((prev) => (prev ? prev.map((s) => (s.id === updated.id ? updated : s)) : prev))
    } catch (err) {
      if (err instanceof SessionExpiredError) {
        onSessionExpired()
        return
      }
      setSaveError(err instanceof Error ? err.message : 'Não foi possível salvar o acesso')
    }
  }

  const active = (staff ?? []).filter((s) => s.active)
  const inactive = (staff ?? []).filter((s) => !s.active)

  return (
    <div className="staff-page">
      <p className="staff-page__subtitle">
        Cadastre e-mail e senha pra pessoa entrar no painel (aba "Sou funcionário" na tela de login). Atendente e visualização veem Hoje e Quadras; administrador vê tudo.
      </p>

      {error && <p className="staff-page__error">{error}</p>}
      {saveError && (
        <p className="staff-page__error" role="alert">
          {saveError}
        </p>
      )}

      {!error && staff === null && <p className="staff-page__loading">Carregando...</p>}

      {staff !== null && (
        <div className="staff-page__layout">
          <form className="staff-page__form card" onSubmit={handleAdd}>
            <h2>Novo funcionário</h2>
            <label className="staff-page__field field">
              <span>Nome</span>
              <input
                className="input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Nome do funcionário"
                required
                minLength={2}
              />
            </label>
            <label className="staff-page__field field">
              <span>E-mail</span>
              <input
                className="input"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="funcionario@email.com"
                required
              />
            </label>
            <label className="staff-page__field field">
              <span>Senha</span>
              <PasswordInput
                className="input"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Mínimo 8 caracteres"
                required
                minLength={8}
              />
              <PasswordMeter password={password} />
            </label>
            <label className="staff-page__field field">
              <span>Permissão</span>
              <select
                className="input"
                value={permission}
                onChange={(event) => setPermission(event.target.value as StaffPermission)}
              >
                {PERMISSIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label} ({option.hint})
                  </option>
                ))}
              </select>
            </label>
            <button type="submit" className="btn btn--primary btn--full" disabled={isSaving}>
              {isSaving ? 'Adicionando...' : '+ Adicionar funcionário'}
            </button>
          </form>

          {active.length === 0 ? (
            <div className="staff-page__empty card">
              <p>Nenhum funcionário cadastrado ainda.</p>
              <span>Depois de cadastrar, ele pode entrar pelo login com "Sou funcionário", usando o e-mail e a senha definidos aqui.</span>
            </div>
          ) : (
            <div className="staff-page__list">
              {active.map((member) => (
                <div key={member.id} className="staff-page__item">
                  <span className="staff-page__avatar" aria-hidden="true">
                    {member.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="staff-page__info">
                    <strong>{member.name}</strong>
                    <small title={member.email}>{member.email}</small>
                    {member.id === user.id ? (
                      <span className="pill pill--info">Você</span>
                    ) : (
                      <select
                        className="input input--sm"
                        aria-label={`Papel de ${member.name}`}
                        value={member.permission}
                        onChange={(event) =>
                          handleChange(member, { permission: event.target.value as StaffPermission })
                        }
                      >
                        {PERMISSIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </span>
                  {member.id !== user.id && (
                    <div className="staff-page__item-actions">
                      <button
                        type="button"
                        className="btn btn--ghost btn--sm"
                        onClick={() => handleChange(member, { active: false })}
                      >
                        Desativar
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {inactive.length > 0 && (
            <details className="staff-page__inactive">
              <summary>Desativados ({inactive.length})</summary>
              <ul>
                {inactive.map((member) => (
                  <li key={member.id}>
                    <span>
                      {member.name} <small>{member.email}</small>
                    </span>
                    <button type="button" className="btn btn--ghost btn--sm" onClick={() => handleChange(member, { active: true })}>
                      Reativar
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </div>
  )
}
