import { useFocusEffect, useNavigation } from 'expo-router'
import { useCallback, useEffect, useRef } from 'react'
import type { ScrollView } from 'react-native'
import { useReduceMotion } from './useReduceMotion'

/**
 * Give the ref to a menu page's ScrollView: a tap on the page's button in the menu bar shows it from the top, whether it is
 * open already (it glides up) or opened by that tap (it is there at once). Coming back to it any other way, such as Back
 * from a film or a chat, leaves it where it was.
 */
export function useTopOnTab() {
  const page = useRef<ScrollView>(null)
  const navigation = useNavigation()
  const reduceMotion = useReduceMotion()
  const opening = useRef(false)

  useEffect(
    () =>
      // Heard by this page only, and before the bar opens it.
      navigation.addListener('tabPress' as never, () => {
        const here = navigation.isFocused()
        opening.current = !here
        page.current?.scrollTo({ y: 0, animated: here && !reduceMotion })
      }),
    [navigation, reduceMotion]
  )
  // A browser doesn't scroll a page that isn't showing, so it is done once more now that it is.
  useFocusEffect(
    useCallback(() => {
      if (!opening.current) return
      opening.current = false
      page.current?.scrollTo({ y: 0, animated: false })
    }, [])
  )
  return page
}
