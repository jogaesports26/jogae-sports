import { usePainelContext } from '../panel/PainelLayout'
import CourtList from './CourtList'
import { isManager } from '../../shared/lib/roles'
import './QuadrasPage.css'

export default function QuadrasPage() {
  const { user, onSessionExpired } = usePainelContext()
  const canManage = isManager(user)

  return (
    <div className="quadras-page">
      <h1>Suas quadras</h1>
      <p className="quadras-page__subtitle">
        {canManage ? 'Cadastre suas quadras e configure os preços por horário.' : 'Escolha uma quadra para ver a agenda.'}
      </p>

      <CourtList canManage={canManage} onSessionExpired={onSessionExpired} />
    </div>
  )
}
