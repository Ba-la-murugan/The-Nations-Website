import { useEffect } from 'react'
import { Navigate, Routes, Route, useLocation, useParams } from 'react-router-dom'
import { BAND_URL, Shell } from './components/Shell'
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
  if (slug === 'how-cwl-works') {
    return <Navigate to="/rules/monthly-cwl-schedule" replace />
  }
  return <Navigate to={`/rules/${slug}`} replace />
}

function BandRedirectPage() {
  useEffect(() => {
    window.location.replace(BAND_URL)
  }, [])

  return (
    <div className="page" style={{ textAlign: 'center', paddingBlock: 'var(--space-10)' }}>
      <h1 style={{ marginBottom: 'var(--space-3)' }}>Opening BAND…</h1>
      <p className="hint">
        Taking you to The Nations on BAND. If nothing happens,{' '}
        <a href={BAND_URL} rel="noopener noreferrer">
          click here
        </a>
        .
      </p>
    </div>
  )
}

function ScrollToTop() {
  const { pathname } = useLocation()

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' })
  }, [pathname])

  return null
}

export function App() {
  return (
    <Shell>
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/band" element={<BandRedirectPage />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/about-fwa" element={<FwaPage />} />
        <Route path="/fwa" element={<Navigate to="/about-fwa" replace />} />
        <Route path="/clans" element={<ClansPage />} />
        <Route path="/updates" element={<PulsePage />} />
        <Route path="/pulse" element={<Navigate to="/updates" replace />} />
        <Route path="/family-rules" element={<CodePage />} />
        <Route path="/code" element={<Navigate to="/family-rules" replace />} />
        <Route path="/rules" element={<DocsHomePage />} />
        <Route path="/rules/how-cwl-works" element={<Navigate to="/rules/monthly-cwl-schedule" replace />} />
        <Route path="/rules/:slug" element={<DocPage />} />
        <Route path="/docs" element={<Navigate to="/rules" replace />} />
        <Route path="/docs/:slug" element={<NavigateToRules />} />
        <Route path="/terms-of-use" element={<TermsPage />} />
        <Route path="/terms" element={<Navigate to="/terms-of-use" replace />} />
        <Route path="/privacy-policy" element={<PrivacyPage />} />
        <Route path="/privacy" element={<Navigate to="/privacy-policy" replace />} />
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
