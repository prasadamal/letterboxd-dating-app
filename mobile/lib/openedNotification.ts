import { secureStorage } from './session'

const KEY = 'twotickets_opened_notifications'
/** How many are remembered: Android hands over the one that opened the app, not the last one tapped since. */
const REMEMBER = 20

type Tapped = { notification: { date: number; request: { identifier: string } } }

/** Opened in this run: the same tap arrives again after signing out and in. */
const opened = new Set<string>()

async function openedBefore(): Promise<string[]> {
  try {
    const list = JSON.parse((await secureStorage.getItem(KEY)) ?? '[]')
    return Array.isArray(list) ? list.filter((k) => typeof k === 'string') : []
  } catch {
    return []
  }
}

/**
 * True the first time a notification is opened. Android hands the one that opened the app over again when it
 * reopens TwoTickets after closing it to free memory; that time the app just starts as usual.
 */
export async function firstOpening({ notification }: Tapped): Promise<boolean> {
  // Its number alone isn't enough: a daily reminder can use the same one every day.
  const key = `${notification.request.identifier}@${notification.date}`
  if (opened.has(key)) return false
  opened.add(key)
  const before = await openedBefore()
  if (before.includes(key)) return false
  await secureStorage.setItem(KEY, JSON.stringify([key, ...before].slice(0, REMEMBER))).catch(() => null)
  return true
}
