import { useEffect } from 'react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { useDocumentTitle } from '../../shared/hooks/useDocumentTitle'
import ClientScreen from './ClientScreen'
import ClientsScreen from './ClientsScreen'
import Layout from './Layout'
import LoginScreen from './LoginScreen'
import OverviewScreen from './OverviewScreen'
import PasswordScreen from './PasswordScreen'
import './platform.css'

/** Área de quem opera o Jogaê. Carregada só quando alguém abre /plataforma. */
export default function PlatformApp() {
  useDocumentTitle('Plataforma')

  // Fora dos buscadores (o servidor também manda o cabeçalho).
  useEffect(() => {
    const meta = document.createElement('meta')
    meta.name = 'robots'
    meta.content = 'noindex, nofollow'
    document.head.appendChild(meta)
    return () => meta.remove()
  }, [])

  return (
    <Routes>
      <Route index element={<LoginScreen />} />
      <Route element={<Layout />}>
        <Route path="visao-geral" element={<OverviewScreen />} />
        <Route path="clientes" element={<ClientsScreen />} />
        <Route path="clientes/:id" element={<ClientScreen />} />
        <Route path="senha" element={<PasswordScreen />} />
      </Route>
      <Route path="*" element={<Navigate to="/plataforma" replace />} />
    </Routes>
  )
}
