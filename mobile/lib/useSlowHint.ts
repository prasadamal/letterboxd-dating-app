import { useEffect, useState } from 'react'

// An answer takes about a second. On a poor connection it takes longer, and while the server is away the app keeps trying
// for a minute (lib/api.ts). While `waiting` is true for longer than `after` ms, this turns true so the screen can say so.
export const SLOW_HINT = 'This is taking longer than usual. Still trying…'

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
