import { useEffect } from 'react'
import { Navigate, Routes, Route, useLocation, useParams } from 'react-router-dom'
import { Shell } from './components/Shell'
import { HomePage } from './pages/HomePage'
import { AboutPage } from './pages/AboutPage'
import { ClansPage } from './pages/ClansPage'
import { PulsePage } from './pages/PulsePage'
import { CodePage } from './pages/CodePage'
import { FwaPage } from './pages/FwaPage'
import { DocsHomePage, DocPage } from './pages/DocsPage'
import { TermsPage } from './pages/TermsPage'
import { PrivacyPage } from './pages/PrivacyPage'
import { LoginPage } from './pages/LoginPage'
import { NotFoundPage } from './pages/NotFoundPage'
import { CwlBoardPage, WhichClanPage, BasesPage } from './pages/members/CwlPages'
import { DashboardPage } from './pages/app/DashboardPage'
import { ProfilePage } from './pages/app/ProfilePage'
import { NotificationsPage } from './pages/app/NotificationsPage'
import { UpgradesPage } from './pages/app/UpgradesPage'
import { HelpListPage, HelpThreadPage } from './pages/app/HelpPages'
import { LeadersAnnouncementsPage, LeadersPlayersPage } from './pages/app/LeadersPages'
import { RepsWarsPage } from './pages/app/RepsPages'
import { CwlBotPage, CwlRulePage, CwlResultsPage } from './pages/app/CwlTeamPages'
import {
  AdminUsersPage,
  AdminRolesPage,
  AdminHelpPage,
  AdminRecordPage,
  AdminHealthPage,
} from './pages/app/AdminPages'

function NavigateToRules() {
  const { slug = '' } = useParams()
  return <Navigate to={`/rules/${slug}`} replace />
}

function ScrollToTop() {
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [pathname])

  return null
}

export function App() {
  return (
    <Shell>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/clans" element={<ClansPage />} />
        <Route path="/updates" element={<PulsePage />} />
        <Route path="/pulse" element={<Navigate to="/updates" replace />} />
        <Route path="/code" element={<CodePage />} />
        <Route path="/fwa" element={<FwaPage />} />
        <Route path="/rules" element={<DocsHomePage />} />
        <Route path="/rules/:slug" element={<DocPage />} />
        <Route path="/docs" element={<Navigate to="/rules" replace />} />
        <Route path="/docs/:slug" element={<NavigateToRules />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/login" element={<LoginPage />} />

        <Route path="/cwl" element={<CwlBoardPage />} />
        <Route path="/cwl/which-clan" element={<WhichClanPage />} />
        <Route path="/bases" element={<BasesPage />} />

        <Route path="/app" element={<DashboardPage />} />
        <Route path="/app/profile" element={<ProfilePage />} />
        <Route path="/app/upgrades" element={<UpgradesPage />} />
        <Route path="/app/notifications" element={<NotificationsPage />} />
        <Route path="/app/help" element={<HelpListPage />} />
        <Route path="/app/help/:number" element={<HelpThreadPage />} />
        <Route path="/app/leaders/announcements" element={<LeadersAnnouncementsPage />} />
        <Route path="/app/leaders/players" element={<LeadersPlayersPage />} />
        <Route path="/app/reps/wars" element={<RepsWarsPage />} />
        <Route path="/app/cwl-team/bot" element={<CwlBotPage />} />
        <Route path="/app/cwl-team/which-clan" element={<CwlRulePage />} />
        <Route path="/app/cwl-team/results" element={<CwlResultsPage />} />
        <Route path="/app/admin/users" element={<AdminUsersPage />} />
        <Route path="/app/admin/roles" element={<AdminRolesPage />} />
        <Route path="/app/admin/help" element={<AdminHelpPage />} />
        <Route path="/app/admin/record" element={<AdminRecordPage />} />
        <Route path="/app/admin/health" element={<AdminHealthPage />} />

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Shell>
  )
}
