import { Fragment, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { BrandMark } from '../components/BrandMark.jsx'
import { FromAriyoo } from '../components/FromAriyoo.jsx'
import { inlineRuns, markdownBlocks } from '../lib/markdown.js'
import privacyPolicy from '../../docs/legal/PRIVACY_POLICY.md?raw'
import termsOfService from '../../docs/legal/TERMS_OF_SERVICE.md?raw'

// Public pages Google Play and the app link to: the privacy policy, the terms and how to delete an account. No sign-in
// needed. The policy and terms are read from docs/legal at build time, so the pages and the documents never differ.

const SUPPORT_EMAIL = 'support@ariyoo.app'

function Inline({ text }) {
  return inlineRuns(text).map((run, i) => (run.bold ? <strong key={i}>{run.text}</strong> : <Fragment key={i}>{run.text}</Fragment>))
}

function LegalShell({ title, children }) {
  useEffect(() => {
    document.title = `${title} · TwoTickets`
  }, [title])
  return (
    <div className="taste-page">
      <main className="how-column legal-page">
        <header className="taste-top">
          <Link to="/" aria-label="TwoTickets home">
            <BrandMark />
          </Link>
        </header>
        {children}
        <nav className="legal-links" aria-label="More">
          <Link to="/privacy">Privacy Policy</Link> · <Link to="/terms">Terms of Service</Link> · <Link to="/delete-account">Delete your account</Link> ·{' '}
          <Link to="/how-matching-works">How matching works</Link>
        </nav>
        <FromAriyoo className="landing-from" />
      </main>
    </div>
  )
}

function LegalDocument({ title, source }) {
  const blocks = markdownBlocks(source)
  return (
    <LegalShell title={title}>
      <article className="panel legal-doc">
        {blocks.map((block, i) => {
          if (block.type === 'h1') return <h1 key={i}>{block.text.replace(/\s+—\s+TwoTickets$/, '')}</h1>
          if (block.type === 'h2') return <h2 key={i}>{block.text}</h2>
          if (block.type === 'ul') {
            return (
              <ul key={i}>
                {block.items.map((item, j) => (
                  <li key={j}>
                    <Inline text={item} />
                  </li>
                ))}
              </ul>
            )
          }
          return (
            <p key={i}>
              {block.lines.map((line, j) => (
                <Fragment key={j}>
                  {j > 0 && <br />}
                  <Inline text={line} />
                </Fragment>
              ))}
            </p>
          )
        })}
      </article>
    </LegalShell>
  )
}

export function PrivacyPage() {
  return <LegalDocument title="Privacy Policy" source={privacyPolicy} />
}

export function TermsPage() {
  return <LegalDocument title="Terms of Service" source={termsOfService} />
}

export function DeleteAccountPage() {
  const mail = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Delete my TwoTickets account')}`
  return (
    <LegalShell title="Delete your account">
      <section className="how-hero">
        <p className="panel-label">TwoTickets account</p>
        <h1>Delete your account</h1>
        <p className="muted-text">You can delete your TwoTickets account at any time. Deleting it is permanent and can’t be undone.</p>
      </section>

      <section className="panel legal-doc">
        <h2>In the app</h2>
        <ol>
          <li>Open TwoTickets and go to <strong>Settings</strong>.</li>
          <li>
            Tap <strong>Delete account</strong>, then <strong>Delete</strong> to confirm.
          </li>
        </ol>
        <p className="muted-text">Your account is deleted straight away.</p>
      </section>

      <section className="panel legal-doc">
        <h2>Can’t open the app?</h2>
        <p>
          Email <a href={mail}>{SUPPORT_EMAIL}</a> from the email address on your account, with the subject “Delete my
          TwoTickets account”. We’ll delete it and reply to confirm.
        </p>
      </section>

      <section className="panel legal-doc">
        <h2>What is deleted</h2>
        <ul>
          <li>Your profile, photo, film answers, picks, diary and watchlist</li>
          <li>Your film friends, likes, matches and messages, including your conversations with others</li>
          <li>Your device tokens for notifications</li>
        </ul>
        <h2>What we keep</h2>
        <ul>
          <li>An anonymous record of reports involving your account, for safety</li>
          <li>Feedback you sent us, without your name on it</li>
          <li>Short-lived server logs</li>
        </ul>
        <p className="muted-text">
          More in our <Link to="/privacy">Privacy Policy</Link>.
        </p>
      </section>
    </LegalShell>
  )
}
