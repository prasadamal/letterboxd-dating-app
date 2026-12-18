import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { BrandMark } from '../components/BrandMark.jsx'
import { FromAriyoo } from '../components/FromAriyoo.jsx'

// Public page: how the taste match % is worked out, in plain words, and a short FAQ. No sign-in needed.
// Keep it in step with server/lib/tasteMatch.js (the header comment there is the source of truth).

const STEPS = [
  {
    emoji: '🎬',
    title: 'You answer films',
    body: 'Every film you see in TwoTickets gets one answer: liked it, didn’t like it, seen it but so-so, or haven’t seen it. The daily ten, Explore and your Letterboxd import all feed the same answers.'
  },
  {
    emoji: '⭐',
    title: 'Your picks lead',
    body: 'You choose the two films you love most and the two you can’t stand. Sharing a pick with someone is the strongest sign you’ll click: one shared pick puts you at 75% or more, four at 95% or more, unless the films you both answered mostly disagree.'
  },
  {
    emoji: '🎯',
    title: 'Surprising agreements count most',
    body: 'On films you both answered, agreeing on something everyone loves says little. Both disliking a crowd favourite, or both loving a film that splits people, says a lot. One loving what the other can’t stand pulls the match down.'
  },
  {
    emoji: '🧭',
    title: 'Taste, not just the same titles',
    body: 'Your answers also build a taste profile: genres, languages, decades, directors, franchises and how mainstream you go. Two people with few films in common can still match through it, say a Ghibli fan and a Makoto Shinkai fan.'
  },
  {
    emoji: '🌱',
    title: 'It starts careful',
    body: 'With little to go on, a match sits near the middle and moves as you both answer more. With nothing to compare yet, there’s no % at all: you’ll see “Too early to tell” instead of a made-up number.'
  }
]

const EXAMPLES = [
  { film: 'Both liked a film almost everyone likes', effect: 'A little closer', width: 22, tone: 'up' },
  { film: 'Both liked a film that splits people', effect: 'Much closer', width: 70, tone: 'up' },
  { film: 'Both disliked a crowd favourite', effect: 'Much closer', width: 80, tone: 'up' },
  { film: 'One liked it, the other didn’t', effect: 'Further apart', width: 60, tone: 'down' },
  { film: 'Both saw it; one or both felt so-so', effect: 'A tiny bit closer', width: 10, tone: 'up' },
  { film: 'One saw it, the other hasn’t', effect: 'A tiny bit apart', width: 10, tone: 'down' }
]

const FAQ = [
  {
    q: 'Do we need films in common to match?',
    a: 'It helps most, but no. Your taste profiles are compared too, so people who love the same kinds of films match even before they’ve answered the same titles. As you answer more of the same films, those take over.'
  },
  {
    q: 'Does disliking a film count?',
    a: 'Yes. Both disliking a film is agreement, and often a stronger one than both liking it. Liking what the other can’t stand pulls the match down.'
  },
  {
    q: 'What does “Too early to tell” mean?',
    a: 'There’s nothing to compare yet: no films you both answered and not enough answers to build a taste profile. Play a few days of the daily ten and it’ll show a %.'
  },
  {
    q: 'Why did my match change?',
    a: 'Every answer either of you gives can move it. Early on it moves a lot; with more films in common it settles.'
  },
  {
    q: 'Does importing from Letterboxd help?',
    a: 'Yes. Your Letterboxd ratings, hearts, diary and watchlist come in as answers, so your matches start from everything you’ve already watched. Nothing you’ve already answered in TwoTickets is changed. TwoTickets isn’t affiliated with or endorsed by Letterboxd.'
  },
  {
    q: 'Do photos, age or location change the %?',
    a: 'No. The match % is only about films. Who you see in People can depend on where you are and who you want to meet, but the % never does.'
  },
  {
    q: 'Who can see my answers?',
    a: 'Friends you add can compare taste with you and see the films you share. Your taste card is only public if you turn it on in Settings.'
  },
  {
    q: 'When can I meet new people?',
    a: 'Film friends work everywhere today. Meeting new people (People) is coming soon, for film fans anywhere.'
  }
]

export default function HowItWorksPage() {
  useEffect(() => {
    document.title = 'How matching works · TwoTickets'
  }, [])

  return (
    <div className="taste-page">
      <main className="how-column">
        <header className="taste-top">
          <Link to="/" aria-label="TwoTickets home">
            <BrandMark />
          </Link>
        </header>

        <section className="how-hero">
          <p className="panel-label">How matching works</p>
          <h1>Your match % is how likely you two react to a film the same way.</h1>
          <p className="muted-text">TwoTickets starts from the films you love and the ones you can’t stand. Here’s what goes into the number.</p>
        </section>

        <ol className="how-steps">
          {STEPS.map((step, i) => (
            <li key={step.title} className="panel how-step">
              <span className="how-emoji" aria-hidden="true">
                {step.emoji}
              </span>
              <div>
                <h2>
                  <span className="how-number">{i + 1}</span> {step.title}
                </h2>
                <p className="muted-text">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>

        <section className="panel">
          <p className="panel-label">One film, two people</p>
          <ul className="how-examples">
            {EXAMPLES.map((ex) => (
              <li key={ex.film}>
                <span className="how-example-film">{ex.film}</span>
                <span className={`how-bar how-bar-${ex.tone}`} aria-hidden="true">
                  <span style={{ width: `${ex.width}%` }} />
                </span>
                <span className={`how-effect how-effect-${ex.tone}`}>{ex.effect}</span>
              </li>
            ))}
          </ul>
          <p className="fine-print how-left">When you’ve both logged a film in your diary, how close your stars are counts too.</p>
        </section>

        <section className="how-faq" aria-labelledby="faq-title">
          <h2 id="faq-title">Questions</h2>
          {FAQ.map((item) => (
            <details key={item.q} className="how-faq-item">
              <summary>{item.q}</summary>
              <p className="muted-text">{item.a}</p>
            </details>
          ))}
        </section>

        <section className="cta-card">
          <h2>See who shares your taste</h2>
          <p>Swipe today’s ten films, add a friend’s code and see your match.</p>
          <Link className="dark-button" to="/">
            Open TwoTickets
          </Link>
        </section>
        <FromAriyoo />
      </main>
    </div>
  )
}
