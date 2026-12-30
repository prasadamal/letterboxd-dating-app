import { useEffect, useState } from 'react'
import { AccessibilityInfo } from 'react-native'

/** True when the person asked their phone or browser for less motion. */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false)
  useEffect(() => {
    let live = true
    AccessibilityInfo.isReduceMotionEnabled().then((value) => live && setReduce(value)).catch(() => null)
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce)
    return () => {
      live = false
      sub.remove()
    }
  }, [])
  return reduce
}
