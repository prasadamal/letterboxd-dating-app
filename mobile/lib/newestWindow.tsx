import { useContext, useLayoutEffect, useSyncExternalStore, type PropsWithChildren } from 'react'
import { AppRegistry, Platform, RootTagContext } from 'react-native'

let newest = 0
const watchers = new Set<() => void>()
const watch = (changed: () => void) => {
  watchers.add(changed)
  return () => {
    watchers.delete(changed)
  }
}

/** What is in it stays only until a newer window is there. Every window has a number, and the numbers go up. */
export function NewestWindow({ children }: PropsWithChildren) {
  const mine = Number(useContext(RootTagContext))
  const replaced = () => mine < newest
  const over = useSyncExternalStore(watch, replaced, replaced)
  useLayoutEffect(() => {
    if (mine <= newest) return
    newest = mine
    watchers.forEach((changed) => changed())
  }, [mine])
  return over ? null : children
}

/**
 * One TwoTickets at a time. When the size of the text or of the display changes, Android builds the app's window again
 * while the app's code goes on. After two changes right behind each other, React Native starts a window that Android has
 * closed already, and never ends it: a second TwoTickets that nobody sees. It takes every page change from the one on the
 * screen (expo-router keeps them in one list for both), which stays on its empty first page until the app is closed.
 * Not while developing, where the red page with an error is a window of its own.
 */
export function oneWindowAtATime() {
  if (Platform.OS !== 'android' || __DEV__) return
  AppRegistry.setWrapperComponentProvider(() => NewestWindow)
}
