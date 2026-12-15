import { useEffect, useState } from 'react'
import { Route, Routes } from 'react-router-dom'
import { apiFetch, clearToken, getToken } from './lib/api.js'
import AuthPage from './pages/AuthPage.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import AdminPage from './pages/AdminPage.jsx'
import ResetPasswordPage from './pages/ResetPasswordPage.jsx'
import VerifyEmailPage from './pages/VerifyEmailPage.jsx'
import TasteCardPage from './pages/TasteCardPage.jsx'
import ChallengePage from './pages/ChallengePage.jsx'
import { DeleteAccountPage, PrivacyPage, TermsPage } from './pages/LegalPages.jsx'
import HowItWorksPage from './pages/HowItWorksPage.jsx'

export default function App() {
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    async function bootstrap() {
      const token = getToken()
      if (!token) {
        setReady(true)
        return
      }

      try {
        const data = await apiFetch('/auth/me', {}, token)
        setUser(data.user)
      } catch {
        clearToken()
      } finally {
        setReady(true)
      }
    }

    bootstrap()
  }, [])

  if (!ready) return <div className="loading">Loading TwoTickets…</div>

  return (
    <Routes>
      <Route path="/admin" element={<AdminPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route path="/verify-email" element={<VerifyEmailPage />} />
      <Route path="/taste/:code" element={<TasteCardPage signedIn={Boolean(user)} />} />
      <Route path="/c/:code" element={<ChallengePage />} />
      <Route path="/how-matching-works" element={<HowItWorksPage />} />
      <Route path="/faq" element={<HowItWorksPage />} />
      <Route path="/privacy" element={<PrivacyPage />} />
      <Route path="/terms" element={<TermsPage />} />
      <Route path="/delete-account" element={<DeleteAccountPage />} />
      <Route path="/*" element={user ? <DashboardPage user={user} setUser={setUser} /> : <AuthPage onAuth={setUser} />} />
    </Routes>
  )
}
