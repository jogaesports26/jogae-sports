import { useState } from 'react'
import { Navigate, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { clearPlatformToken, fetchMe, logout, platformToken } from './api'
import type { PlatformContext } from './context'
import { useLoad } from './useLoad'

const DEMO_KEY = 'jogae_platform_demo'
const readDemo = () => {
  try {
    return sessionStorage.getItem(DEMO_KEY) === '1'
  } catch {
    return false
  }
}

const LINKS = [
  { to: '/plataforma/visao-geral', label: 'Visão geral' },
  { to: '/plataforma/clientes', label: 'Clientes' },
  { to: '/plataforma/senha', label: 'Minha senha' },
]

function Shell() {
  const navigate = useNavigate()
  const me = useLoad('me', fetchMe)
  const [includeDemo, setDemo] = useState(readDemo)

  function setIncludeDemo(value: boolean) {
    setDemo(value)
    try {
      sessionStorage.setItem(DEMO_KEY, value ? '1' : '0')
    } catch {
      // a escolha vale só enquanto a tela estiver aberta
    }
  }

  async function leave() {
    // Sai daqui mesmo que o servidor não responda.
    await logout().catch(() => {})
    clearPlatformToken()
    navigate('/plataforma', { replace: true })
  }

  return (
    <div className="plataforma">
      <a className="plataforma-skip" href="#conteudo">Pular para o conteúdo</a>
      <nav className="plataforma-menu" aria-label="Plataforma">
        <p className="plataforma-brand">
          Jogaê <small>{me.data ? me.data.name : 'Plataforma'}</small>
        </p>
        {LINKS.map((link) => (
          <NavLink key={link.to} to={link.to} className="plataforma-menu__link">
            {link.label}
          </NavLink>
        ))}
        <button type="button" className="plataforma-menu__link" onClick={leave}>
          Sair
        </button>
      </nav>
      <main className="plataforma-main" id="conteudo" tabIndex={-1}>
        {me.error && <p className="plataforma-error" role="alert">{me.error}</p>}
        <Outlet context={{ includeDemo, setIncludeDemo } satisfies PlatformContext} />
      </main>
    </div>
  )
}

export default function Layout() {
  return platformToken() ? <Shell /> : <Navigate to="/plataforma" replace />
}
