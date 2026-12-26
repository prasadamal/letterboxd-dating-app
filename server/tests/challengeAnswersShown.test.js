// Who answered a member's film challenges, as the member sees it.
import test from 'node:test'
import assert from 'node:assert/strict'
import { useMemoryDatabase } from './memoryDatabase.js'

process.env.JWT_SECRET = 'isolated-challenge-answers-test'
process.env.SUPABASE_URL = 'https://example.supabase.co'
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-service-role'
const { supabase } = await import('../supabaseClient.js')
const { getMyChallenge, getMyThreeChallenges } = await import('../services/challengeService.js')

const person = (n) => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`
const OWNER = person(1)
const [FRIEND, BLOCKED_BY_OWNER, BLOCKED_THE_OWNER] = [person(2), person(3), person(4)]
const NOW = new Date('2026-12-26T12:00:00Z')
const at = (minutes) => new Date(NOW.getTime() - minutes * 60_000).toISOString()
const answers = { 1: 'love', 2: 'hate', 3: 'meh' }
const movies = [1, 2, 3].map((id) => ({ id, title: `Film ${id}`, year: 2000 + id, genres: [], origin_language: 'en', imdb_id: null }))
const link = (code, minutes, kind = 'three') => ({
  code, owner_id: OWNER, day: '2026-12-26', kind, movie_ids: [1, 2, 3], answers, created_at: at(minutes), expires_at: null
})
const answer = (code, name, responder, minutes) => ({
  id: `${code}-${name}`, code, responder_id: responder, responder_name: name, answers, score: 50, same_count: 1, created_at: at(minutes)
})
const people = (code) => [
  answer(code, 'Friend', FRIEND, 1),
  answer(code, 'Blocked by me', BLOCKED_BY_OWNER, 2),
  answer(code, 'Blocked me', BLOCKED_THE_OWNER, 3),
  answer(code, 'Not signed in', null, 4)
]
const blocks = [
  { blocker_id: OWNER, blocked_id: BLOCKED_BY_OWNER },
  { blocker_id: BLOCKED_THE_OWNER, blocked_id: OWNER },
  // Someone else's block has nothing to do with this list.
  { blocker_id: person(9), blocked_id: FRIEND }
]
const users = [{ id: OWNER, display_name: 'Asha' }]

test('today’s challenge: nobody either side has blocked is in the list of answers', async () => {
  const memory = useMemoryDatabase(supabase, { users, movies, blocks, challenges: [link('DAYDAYDA', 10, 'daily')], challenge_responses: people('DAYDAYDA') })
  try {
    const { challenge } = await getMyChallenge(OWNER, NOW)
    assert.deepEqual(challenge.responses.map((r) => r.name).sort(), ['Friend', 'Not signed in'])
    assert.ok(!JSON.stringify(challenge).includes(FRIEND), 'nobody’s account id is sent along')
  } finally {
    memory.restore()
  }
})

test('three-film links: the same', async () => {
  const memory = useMemoryDatabase(supabase, { users, movies, blocks, challenges: [link('THREETHR', 10)], challenge_responses: people('THREETHR') })
  try {
    const { challenges } = await getMyThreeChallenges(OWNER)
    assert.deepEqual(challenges[0].responses.map((r) => r.name).sort(), ['Friend', 'Not signed in'])
    assert.ok(!JSON.stringify(challenges).includes(FRIEND), 'nobody’s account id is sent along')
  } finally {
    memory.restore()
  }
})

test('busy links leave the answers of an older link where they are', async () => {
  // Three links with all the answers they can take, all newer than the one answer to the oldest link.
  const busy = ['BUSYAAAA', 'BUSYBBBB', 'BUSYCCCC']
  const responses = [
    ...busy.flatMap((code) => Array.from({ length: 200 }, (_, i) => answer(code, `Guest ${i}`, null, i))),
    answer('QUIETQUI', 'Friend', FRIEND, 5000)
  ]
  const memory = useMemoryDatabase(supabase, { users, movies, blocks, challenges: [...busy.map((code, i) => link(code, i)), link('QUIETQUI', 6000)], challenge_responses: responses })
  try {
    const { challenges } = await getMyThreeChallenges(OWNER)
    assert.deepEqual(challenges.map((c) => [c.code, c.responses.length]), [['BUSYAAAA', 50], ['BUSYBBBB', 50], ['BUSYCCCC', 50], ['QUIETQUI', 1]])
    assert.equal(challenges[0].responses[0].name, 'Guest 0', 'newest first')
  } finally {
    memory.restore()
  }
})
