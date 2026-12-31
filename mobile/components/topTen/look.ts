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

// How wide Oswald Bold's capitals are, in em, spacing included; anything else counts as a wide one.
const EM: Record<string, number> = { A: 0.57, B: 0.61, C: 0.58, D: 0.61, E: 0.47, F: 0.45, G: 0.6, H: 0.63, I: 0.32, J: 0.37, K: 0.59, L: 0.46, M: 0.72, N: 0.58, O: 0.61, P: 0.59, Q: 0.61, R: 0.62, S: 0.53, T: 0.47, U: 0.61, V: 0.55, W: 0.72, X: 0.54, Y: 0.51, Z: 0.45, ' ': 0.28, ':': 0.3 }
/** A word of wide letters ("DHURANDHAR:") needs more than its length says; one of narrow letters keeps to it. */
const wide = (word: string, each: number) => Math.max(word.length * each, [...word.toUpperCase()].reduce((sum, letter) => sum + (EM[letter] ?? 0.6), 0))

/** Capitals on the letter board: the size at which a title still fits its row (Oswald capitals average 0.5em). */
export function boardSize(title: string, width: number, most: number) {
  return Math.min(most, Math.floor((width / Math.max(6 * 0.565, wide(title, 0.565))) * 10) / 10)
}

/** The biggest capitals at which a title fits a ticket without breaking a word (Oswald capitals average 0.54em with spacing). */
export function ticketSize(title: string, width: number, height: number, most = 37, least = 15) {
  for (let size = most; size > least; size--) {
    let lines = 1
    let used = 0
    for (const word of title.split(/\s+/)) {
      const long = wide(word, 0.54) * size
      if (long > width) lines = 99
      if (used && used + 0.54 * size + long > width) {
        lines++
        used = 0
      }
      used += (used ? 0.54 * size : 0) + long
    }
    if (lines <= 3 && lines * Math.round(size * 1.14) <= height) return size
  }
  return least
}

// How wide Space Grotesk Bold's letters are, in hundredths of their size, by width.
const GROTESK = new Map<string, number>(
  Object.entries({
    27: "Iijl,'’ ", 30: ':.!', 40: '()/r', 46: '-1ft', 53: 'szF', 56: 'kvEL7', 59: 'acexTZ2&?', 62: 'Phnouy3568JSVY9', 66: 'bdgpqABCGHKRX04', 68: 'DNOQU', 78: 'w', 90: 'mMW'
  }).flatMap(([wide, letters]) => [...letters].map((letter) => [letter, Number(wide) / 100]))
)
/** The words' width in Space Grotesk, in em. Letters with accents are as wide as those without; other scripts count as wide. */
export function groteskWidth(words: string) {
  return [...words.normalize('NFC')].reduce((sum, letter) => sum + (GROTESK.get(letter) ?? GROTESK.get(letter.normalize('NFD')[0]) ?? 1.05), 0)
}

/** How much closer together the big title's letters stand, in em, and how far apart its lines are. */
export const TIGHT = 0.03
export const PITCH = 1.04

/**
 * The minimal look's number 1: as big as its room allows, broken between words into one to three lines. Fewer lines win
 * unless one more makes the letters a quarter bigger.
 */
export function bigTitle(title: string, width: number, height: number, most = 66, least = 12): { size: number; lines: string[] } {
  const words = title.trim().split(/\s+/)
  const across = (line: string) => groteskWidth(line) - TIGHT * line.length
  let best: { size: number; lines: string[] } | null = null
  for (let count = 1; count <= Math.min(3, words.length); count++) {
    for (let size = Math.min(most, Math.floor(height / (count * PITCH))); size >= least; size--) {
      const lines: string[] = []
      for (const word of words) {
        const longer = lines.length ? `${lines[lines.length - 1]} ${word}` : word
        if (lines.length && across(longer) * size <= width) lines[lines.length - 1] = longer
        else lines.push(word)
      }
      if (lines.length > count || lines.some((line) => across(line) * size > width)) continue
      if (!best || size > best.size * 1.25) best = { size, lines }
      break
    }
  }
  // One endless word: as big as it can be on one line.
  return best ?? { size: Math.max(6, Math.floor(width / across(title))), lines: [title] }
}

/** The quiet list under it: the size at which a title still fits its row. */
export function quietSize(title: string, width: number, most: number) {
  return Math.min(most, Math.floor((width / groteskWidth(title)) * 2) / 2)
}
