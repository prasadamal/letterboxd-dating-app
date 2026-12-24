import { useCallback, useRef, useState } from 'react'
import { ApiError, apiFetch } from './api'
import type { DatingProfile } from './types'

export type DeckMeta = { remainingInPool?: number; swipedCount?: number; regionOnly?: boolean }

/** The next person in the deck, for the card on People and for Meet people itself. `on`: open, and switched on. */
export function useMeetDeck(on: boolean) {
  const [profile, setProfile] = useState<DatingProfile | null>(null)
  const [meta, setMeta] = useState<DeckMeta | null>(null)
  const [needsPhoto, setNeedsPhoto] = useState(false)
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState('')
  // Only the newest load may change the screen: coming back while an older one runs must not bring back someone
  // already answered.
  const latest = useRef(0)

  const load = useCallback(async () => {
    const request = ++latest.current
    if (!on) {
      setLoading(false)
      return
    }
    setLoading(true)
    try {
      const data = await apiFetch<{ profile: DatingProfile | null; meta?: DeckMeta }>('/dating/deck')
      if (request !== latest.current) return
      setProfile(data.profile)
      setMeta(data.meta || null)
      setNeedsPhoto(false)
      setMessage('')
    } catch (err) {
      if (request !== latest.current) return
      setProfile(null)
      const incomplete = err instanceof ApiError && err.code === 'PROFILE_INCOMPLETE'
      setNeedsPhoto(incomplete)
      setMessage(incomplete ? '' : err instanceof Error ? err.message : 'Could not load profiles')
    } finally {
      if (request === latest.current) setLoading(false)
    }
  }, [on])

  return { profile, meta, needsPhoto, loading, message, setMessage, load }
}

/** "24 people in your deck · India" */
export function deckLine(meta: DeckMeta | null, country?: string | null) {
  if (!meta) return ''
  const n = meta.remainingInPool ?? 0
  return `${n} ${n === 1 ? 'person' : 'people'} in your deck${country ? ` · ${country}` : ''}`
}
