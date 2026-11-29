import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import LandingPage from '../features/landing/LandingPage'
import LoginPage from '../features/auth/LoginPage'
import RegisterPage from '../features/auth/RegisterPage'
import ForgotPasswordPage from '../features/auth/ForgotPasswordPage'
import ResetPasswordPage from '../features/auth/ResetPasswordPage'
import PainelLayout from '../features/panel/PainelLayout'
import OverviewPage from '../features/panel/OverviewPage'
import QuadrasPage from '../features/courts/QuadrasPage'
import CourtDetailLayout from '../features/courts/CourtDetailLayout'
import AgendaPage from '../features/agenda/AgendaPage'
import CourtPricingPage from '../features/courts/CourtPricingPage'
import CourtWaitlistPage from '../features/courts/CourtWaitlistPage'
import CourtMaintenancePage from '../features/courts/CourtMaintenancePage'
import ReportsPage from '../features/reports/ReportsPage'
import CustomersPage from '../features/customers/CustomersPage'
import TeamLayout from '../features/team/TeamLayout'
import InstructorsPage from '../features/team/InstructorsPage'
import CouponsPage from '../features/catalog/CouponsPage'
import EquipmentPage from '../features/catalog/EquipmentPage'
import AvaliacoesPage from '../features/reviews/AvaliacoesPage'
import StaffPage from '../features/team/StaffPage'
import SettingsPage from '../features/settings/SettingsPage'
import PortalLayout from '../features/storefront/PortalLayout'
import EmbedLayout from '../features/storefront/EmbedLayout'
import EstablishmentPage from '../features/storefront/EstablishmentPage'
import CourtBookingPage from '../features/booking/CourtBookingPage'
import PlayerReservationsPage from '../features/player/PlayerReservationsPage'
import NotFoundPage from './NotFoundPage'
import LegalPage from '../features/legal/LegalPage'
import WeekAgendaPage from '../features/agenda/WeekAgendaPage'
import ToastHost from '../shared/components/ToastHost'

// Só quem abre /plataforma baixa essas telas.
const PlatformApp = lazy(() => import('../features/platform/PlatformApp'))

function App() {
  return (
    <BrowserRouter>
      <ToastHost />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/cadastro" element={<RegisterPage />} />
        <Route path="/esqueci-senha" element={<ForgotPasswordPage />} />
        <Route path="/redefinir-senha" element={<ResetPasswordPage />} />
        <Route path="/termos" element={<LegalPage kind="termos" />} />
        <Route path="/privacidade" element={<LegalPage kind="privacidade" />} />
        <Route
          path="/plataforma/*"
          element={
            <Suspense fallback={null}>
              <PlatformApp />
            </Suspense>
          }
        />
        <Route path="/painel" element={<PainelLayout />}>
          <Route index element={<OverviewPage />} />
          <Route path="agenda" element={<Navigate to="/painel" replace />} />
          <Route path="agenda-semanal" element={<WeekAgendaPage />} />
          <Route path="quadras" element={<QuadrasPage />} />
          <Route path="quadras/:courtId" element={<CourtDetailLayout />}>
            <Route index element={<Navigate to="agenda" replace />} />
            <Route path="agenda" element={<AgendaPage />} />
            <Route path="precos" element={<CourtPricingPage />} />
            <Route path="fila-de-espera" element={<CourtWaitlistPage />} />
            <Route path="manutencao" element={<CourtMaintenancePage />} />
          </Route>
          <Route path="relatorios" element={<ReportsPage />} />
          <Route path="clientes" element={<CustomersPage />} />
          <Route path="equipe" element={<TeamLayout />}>
            <Route index element={<Navigate to="instrutores" replace />} />
            <Route path="instrutores" element={<InstructorsPage />} />
            <Route path="acesso" element={<StaffPage />} />
          </Route>
          <Route path="cupons" element={<CouponsPage />} />
          <Route path="equipamentos" element={<EquipmentPage />} />
          <Route path="avaliacoes" element={<AvaliacoesPage />} />
          <Route path="funcionarios" element={<Navigate to="/painel/equipe/acesso" replace />} />
          <Route path="configuracoes" element={<SettingsPage />} />
        </Route>
        <Route path="/minhas-reservas" element={<PortalLayout />}>
          <Route index element={<PlayerReservationsPage />} />
        </Route>
        <Route path="/:slug/embed" element={<EmbedLayout />}>
          <Route index element={<EstablishmentPage />} />
          <Route path=":courtId" element={<CourtBookingPage />} />
        </Route>
        <Route path="/:slug" element={<PortalLayout />}>
          <Route index element={<EstablishmentPage />} />
          <Route path="termos" element={<LegalPage kind="termos" />} />
          <Route path="privacidade" element={<LegalPage kind="privacidade" />} />
          <Route path=":courtId" element={<CourtBookingPage />} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
