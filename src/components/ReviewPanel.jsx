import { useState } from 'react'

// Reports and verification requests on the admin page: who it is about, what was said, and what to do.
const REASONS = {
  harassment: 'Harassment or hate',
  inappropriate: 'Inappropriate photo or message',
  underage: 'May be under 18, or child safety',
  fake_profile: 'Fake profile',
  spam: 'Spam or scam',
  other: 'Something else'
}

const when = (iso) => new Date(iso).toLocaleString()
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`

/** What other members see of this person, and whether the account is suspended or gone. */
function Person({ person, children }) {
  return (
    <div className="review-person">
      {person.photoUrl ? (
        <a href={person.photoUrl} target="_blank" rel="noreferrer" title="Open the photo">
          <img className="review-photo" src={person.photoUrl} alt={`Profile photo of ${person.name}`} />
        </a>
      ) : (
        <div className="review-photo review-nophoto">No photo</div>
      )}
      <div className="review-facts">
        <strong>
          {person.name}
          {person.age ? `, ${person.age}` : ''}
          {person.country ? ` · ${person.country}` : ''}
        </strong>
        {person.suspended && <span className="review-flag">Suspended</span>}
        {person.bio && <p>“{person.bio}”</p>}
        {person.prompts.map((prompt) => (
          <p key={prompt.key}>
            <span className="hero-text">{prompt.question}:</span> {prompt.answer}
          </p>
        ))}
        {children}
      </div>
    </div>
  )
}

function Chat({ chat, names }) {
  if (!chat.messages.length) return <p className="hero-text">There is no chat between them.</p>
  return (
    <div className="review-chat">
      {chat.more && <p className="hero-text">Only the newest {chat.messages.length} messages are shown.</p>}
      {chat.messages.map((message) => (
        <p key={message.id}>
          <strong>{names[message.from]}</strong> <span className="hero-text">{when(message.at)}</span>
          <br />
          {message.text}
        </p>
      ))}
    </div>
  )
}

export default function ReviewPanel({ items, people, act }) {
  // Opened chats, by report. Each one is asked for on its own (and the look is logged).
  const [chats, setChats] = useState({})
  const [busy, setBusy] = useState(false)

  /** Runs one change, then reloads the lists. `ask`: a question to confirm first. */
  async function run(method, path, body, done, ask) {
    if (busy || (ask && !window.confirm(ask))) return
    setBusy(true)
    await act(method, path, body, done)
    setBusy(false)
  }

  async function toggleChat(id) {
    if (chats[id]) return setChats(({ [id]: _closed, ...rest }) => rest)
    setBusy(true)
    const data = await act('GET', `/moderation/${id}/chat`)
    if (data) setChats((open) => ({ ...open, [id]: data.chat }))
    setBusy(false)
  }

  const suspension = (person, suspended) =>
    run(
      'PATCH',
      `/users/${person.id}/suspension`,
      { suspended, reason: suspended ? 'Suspended from the admin page' : 'Suspension lifted from the admin page' },
      suspended ? `${person.name} is suspended.` : `${person.name} can use TwoTickets again.`,
      suspended ? `Suspend ${person.name}? They are signed out at once and hidden from everyone. You can lift it again here.` : ''
    )
  const takePhotoDown = (person) =>
    run('DELETE', `/users/${person.id}/photo`, undefined, `${person.name}’s photo is deleted.`, `Delete ${person.name}’s profile photo? It can’t be brought back. The account stays open.`)

  return (
    <>
      <section className="admin-table card-panel">
        <h2>Reports{items.length ? ` (${items.length})` : ''}</h2>
        <p className="hero-text">
          Answer each one within 24 hours. Nude photos, or someone pretending to be another person: gone within 2 hours. Child
          safety: at once.
        </p>
        {!items.length && <p>No reports are waiting.</p>}
        {items.map((item) => {
          const { report, reported, reporter } = item
          return (
            <article key={item.id} className="review-item">
              <div className="review-title">
                <strong>{REASONS[report?.reason] || 'Report'}</strong>
                {report?.reason === 'underage' && <span className="review-flag">Urgent</span>}
                {item.status === 'reviewing' && <span className="review-flag calm">Being looked at</span>}
              </div>
              {report?.details && <p className="review-details">{report.details}</p>}
              <p className="hero-text">
                Report {item.id} · {when(item.created_at)} · from {reporter?.name || 'someone who left'}
              </p>
              {reported ? (
                <Person person={reported}>
                  <p className="hero-text">
                    {count(reported.reports, 'report', 'reports')} about them so far, from {count(reported.reporters, 'person', 'people')}
                  </p>
                </Person>
              ) : (
                <p className="hero-text">The reported account no longer exists.</p>
              )}
              {chats[item.id] && <Chat chat={chats[item.id]} names={{ reported: reported?.name || 'Reported', reporter: reporter?.name || 'Reporter' }} />}
              <div className="review-actions">
                {reported && !reported.deleted && (
                  <>
                    <button className="ghost-button" type="button" disabled={busy} onClick={() => toggleChat(item.id)}>
                      {chats[item.id] ? 'Hide the chat' : 'Show their chat'}
                    </button>
                    {reported.photoUrl && (
                      <button className="ghost-button" type="button" disabled={busy} onClick={() => takePhotoDown(reported)}>
                        Delete photo
                      </button>
                    )}
                    <button className="ghost-button" type="button" disabled={busy} onClick={() => suspension(reported, !reported.suspended)}>
                      {reported.suspended ? 'Lift suspension' : 'Suspend account'}
                    </button>
                  </>
                )}
                {item.status === 'open' && (
                  <button className="ghost-button" type="button" disabled={busy} onClick={() => run('PATCH', `/moderation/${item.id}`, { status: 'reviewing' }, 'Marked. It stays here until you close it.')}>
                    I’m looking at it
                  </button>
                )}
                <button className="ghost-button" type="button" disabled={busy} onClick={() => run('PATCH', `/moderation/${item.id}`, { status: 'dismissed' }, 'Closed: nothing wrong.')}>
                  Close: nothing wrong
                </button>
                <button className="primary-button" type="button" disabled={busy} onClick={() => run('PATCH', `/moderation/${item.id}`, { status: 'resolved' }, 'Closed: dealt with.')}>
                  Close: dealt with
                </button>
              </div>
            </article>
          )
        })}
      </section>

      {people.length > 0 && (
        <section className="admin-table card-panel">
          <h2>Asked to be verified ({people.length})</h2>
          <p className="hero-text">Verify someone only if you are sure the photo and name are really theirs. Other members then see a “Verified” badge.</p>
          {people.map((person) => (
            <article key={person.id} className="review-item">
              <Person person={person} />
              <div className="review-actions">
                <button className="ghost-button" type="button" disabled={busy} onClick={() => run('PATCH', `/users/${person.id}/verification`, { status: 'rejected' }, `${person.name} is not verified. They can ask again.`)}>
                  Not now
                </button>
                <button className="primary-button" type="button" disabled={busy} onClick={() => run('PATCH', `/users/${person.id}/verification`, { status: 'verified' }, `${person.name} is verified.`)}>
                  Verify
                </button>
              </div>
            </article>
          ))}
        </section>
      )}
    </>
  )
}
