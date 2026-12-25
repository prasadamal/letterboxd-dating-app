import { useEffect, useState } from 'react'

// The API runs on a plan that sleeps when nobody has used it for a while; the first request then takes up to
// a minute, or three when the host turns visitors away meanwhile (lib/api.ts). While `waiting` is true for
// longer than `after` ms, this turns true so the screen can say so.
export const SLOW_HINT = 'Waking the server up. The first open after a quiet spell can take a minute or two.'

export function useSlowHint(waiting: boolean, after = 5000): boolean {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => setSlow(true), after)
    return () => {
      clearTimeout(timer)
      setSlow(false)
    }
  }, [waiting, after])
  return waiting && slow
}
