const API_BASE = '/api'
// Kept from the app's old name (ReelMates) on purpose: renaming this key would sign everyone out.
const TOKEN_KEY = 'reelmates_token'
const REFRESH_KEY = 'reelmates_refresh'

export function getToken() {
  return localStorage.getItem(TOKEN_KEY)
}

export function getRefreshToken() {
  return localStorage.getItem(REFRESH_KEY)
}

export function setSession(token, refreshToken) {
  if (token) localStorage.setItem(TOKEN_KEY, token)
  if (refreshToken) localStorage.setItem(REFRESH_KEY, refreshToken)
}

export function setToken(token) {
  setSession(token)
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(REFRESH_KEY)
}

function errorMessage(error) {
  return error?.message || 'Request failed'
}

let refreshInFlight = null

async function refreshAccessToken() {
  if (refreshInFlight) return refreshInFlight
  refreshInFlight = (async () => {
    const refreshToken = getRefreshToken()
    if (!refreshToken) return null
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken })
    })
    if (!res.ok) {
      clearToken()
      return null
    }
    const data = await res.json()
    setSession(data.token, data.refreshToken)
    return data.token
  })()
  try {
    return await refreshInFlight
  } finally {
    refreshInFlight = null
  }
}

export async function apiFetch(path, options = {}, token = getToken()) {
  const skipRefresh = path.startsWith('/auth/refresh') || path.startsWith('/auth/login') || path.startsWith('/auth/signup')

  const request = (accessToken) =>
    fetch(`${API_BASE}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...(options.headers || {})
      }
    })

  let accessToken = token
  let res = await request(accessToken)

  if (res.status === 401 && !skipRefresh) {
    const nextToken = await refreshAccessToken()
    if (nextToken) {
      accessToken = nextToken
      res = await request(accessToken)
    }
  }

  if (!res.ok) {
    const error = await res.json().catch(() => ({ message: 'Request failed' }))
    throw new Error(errorMessage(error))
  }

  return res.json()
}

export function buildTasteSummary(user, match) {
  if (!user || !match) return 'Taste vibe is still being discovered.'

  const sharedLoved = (match.loved || []).filter((movie) => (user.loved || []).includes(movie)).slice(0, 2)
  const sharedHated = (match.hated || []).filter((movie) => (user.hated || []).includes(movie)).slice(0, 2)
  const parts = []

  if (sharedLoved.length) parts.push(`Loved: ${sharedLoved.join(' and ')} like you`)
  if (sharedHated.length) parts.push(`Hated: ${sharedHated.join(' and ')} like you`)

  return parts.join(' · ') || 'Different taste, but definitely interesting.'
}

export function movieLabel(movie) {
  return `${movie.title} (${movie.year})`
}
