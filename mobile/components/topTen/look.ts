// The look of the Top 10 game: paper tickets, a cinema letter board and handwriting, like the twotickets posts.
import { Oswald_600SemiBold } from '@expo-google-fonts/oswald/600SemiBold'
import { Oswald_700Bold } from '@expo-google-fonts/oswald/700Bold'
import { ReenieBeanie_400Regular } from '@expo-google-fonts/reenie-beanie/400Regular'

// Phones load them at the start (app/_layout.tsx). In a browser the game does, so nobody else waits for them.
export const topTenFonts = { Oswald_600SemiBold, Oswald_700Bold, ReenieBeanie_400Regular }

export const board = 'Oswald_700Bold'
export const print = 'Oswald_600SemiBold'
export const hand = 'ReenieBeanie_400Regular'

export const ink = '#26202B'
export const red = '#C8321F'
export const paper = '#F6ECCF'
export const plum = '#33262F'

// Ticket stock: rolls of different paper, so two tickets on the table rarely match.
const STOCK = ['#F3B49F', '#A9D0BE', '#F4D27A', '#B4BEE6', '#E9DFC8', '#F2A66B', '#D8C4EA', '#B9C2A4', '#E9A3A6']
export const stock = (id: number) => STOCK[(Math.abs(id) * 4) % STOCK.length]

/** Nothing hand-cut is straight: a small tilt that stays the same for a film. */
export const tilt = (id: number, most = 1.6) => ((((Math.abs(id) * 37) % 11) - 5) / 5) * most

/** Capitals on the letter board: the size at which a title still fits its row (Oswald capitals average 0.5em). */
export function boardSize(title: string, width: number, most: number) {
  return Math.min(most, Math.floor((width / Math.max(6, title.length) / 0.565) * 10) / 10)
}

/** The biggest capitals at which a title fits a ticket without breaking a word (Oswald capitals average 0.54em with spacing). */
export function ticketSize(title: string, width: number, height: number, most = 37, least = 15) {
  for (let size = most; size > least; size--) {
    const room = Math.floor(width / (size * 0.54))
    let lines = 1
    let used = 0
    for (const word of title.split(/\s+/)) {
      if (word.length > room) lines = 99
      if (used && used + 1 + word.length > room) {
        lines++
        used = 0
      }
      used += (used ? 1 : 0) + word.length
    }
    if (lines <= 3 && lines * Math.round(size * 1.14) <= height) return size
  }
  return least
}
