// Reads a member's own Letterboxd export (the ZIP from Letterboxd → Settings → Data → Export your data, or
// one CSV from it) on the phone. Only film names, years, star ratings, hearts, diary dates and the
// watchlist are kept; reviews, tags and anything else in the export never leave the phone.
import { strFromU8, unzipSync } from 'fflate'

export type LetterboxdFilm = { name: string; year: number | null }
export type LetterboxdImport = {
  ratings: (LetterboxdFilm & { rating: number; date: string | null })[]
  likes: (LetterboxdFilm & { date: string | null })[]
  diary: (LetterboxdFilm & { watchedOn: string; rating: number | null; rewatch: boolean })[]
  watchlist: LetterboxdFilm[]
}

/** RFC 4180 CSV: quoted fields may hold commas, quotes ("") and line breaks. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  const src = text.replace(/^﻿/, '')
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i++ }
      else if (c === '"') quoted = false
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some((v) => v !== '')) rows.push(row)
      row = []
    } else field += c
  }
  row.push(field)
  if (row.some((v) => v !== '')) rows.push(row)
  return rows
}

type Kind = 'ratings' | 'likes' | 'diary' | 'watchlist'

function records(text: string) {
  const [head, ...rest] = parseCsv(text)
  if (!head) return { head: [] as string[], rows: [] as Record<string, string>[] }
  const names = head.map((h) => h.trim())
  return { head: names, rows: rest.map((cells) => Object.fromEntries(names.map((n, i) => [n, (cells[i] ?? '').trim()]))) }
}

/** Which Letterboxd file this is, from its name inside the ZIP or, for a lone CSV, its columns. */
function kindOf(path: string, head: string[]): Kind | null {
  const p = path.toLowerCase().replace(/\\/g, '/')
  // Deleted and orphaned entries live in sub-folders of the export: leave them out.
  if (/(^|\/)(deleted|orphaned)\//.test(p)) return null
  const file = p.split('/').pop() || ''
  if (file === 'ratings.csv') return 'ratings'
  if (file === 'diary.csv') return 'diary'
  if (file === 'watchlist.csv') return 'watchlist'
  if (file === 'films.csv' && /(^|\/)likes\//.test(p)) return 'likes'
  if (p.includes('/')) return null
  // A CSV picked on its own: tell it by its columns.
  if (head.includes('Watched Date')) return 'diary'
  if (head.includes('Rating') && head.includes('Name')) return 'ratings'
  if (head.includes('Name') && head.includes('Year') && file.includes('watchlist')) return 'watchlist'
  return null
}

const year = (v: string) => (/^\d{4}$/.test(v) ? Number(v) : null)
const day = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null)

function addFile(out: LetterboxdImport, kind: Kind, text: string) {
  for (const r of records(text).rows) {
    const name = r.Name
    if (!name) continue
    const film = { name: name.slice(0, 300), year: year(r.Year) }
    if (kind === 'ratings') {
      const rating = Number(r.Rating)
      if (rating >= 0.5 && rating <= 5) out.ratings.push({ ...film, rating, date: day(r.Date) })
    } else if (kind === 'likes') out.likes.push({ ...film, date: day(r.Date) })
    else if (kind === 'diary') {
      const watchedOn = day(r['Watched Date']) || day(r.Date)
      const rating = Number(r.Rating)
      if (watchedOn) out.diary.push({ ...film, watchedOn, rating: rating >= 0.5 && rating <= 5 ? rating : null, rewatch: /^yes$/i.test(r.Rewatch || '') })
    } else out.watchlist.push(film)
  }
}

// Decades of films come to a few MB. A small ZIP can hold files of any size, and unpacking one would take all of the phone's memory.
const MAX_UNPACKED = 50 * 1024 * 1024

/** The export as picked: a ZIP (starts with "PK") or a single CSV. Throws if nothing usable is inside. */
export function readLetterboxdExport(bytes: Uint8Array, fileName = ''): LetterboxdImport {
  const out: LetterboxdImport = { ratings: [], likes: [], diary: [], watchlist: [] }
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b
  if (isZip) {
    let unpacked = 0
    const files = unzipSync(bytes, {
      filter: (f) => {
        if (!f.name.toLowerCase().endsWith('.csv') || !kindOf(f.name, [])) return false
        unpacked += f.originalSize
        if (unpacked > MAX_UNPACKED) throw new Error('That file is too big to be a Letterboxd export.')
        return true
      }
    })
    for (const [path, data] of Object.entries(files)) {
      const kind = kindOf(path, [])
      if (kind) addFile(out, kind, strFromU8(data))
    }
  } else {
    const text = strFromU8(bytes)
    const kind = kindOf(fileName || 'file.csv', records(text).head)
    if (kind) addFile(out, kind, text)
  }
  if (!out.ratings.length && !out.likes.length && !out.diary.length && !out.watchlist.length) {
    throw new Error("That doesn't look like a Letterboxd export. Pick the ZIP Letterboxd emailed you, or ratings.csv from it.")
  }
  return out
}

/** "412 ratings · 120 diary entries · 35 on your watchlist" for the confirm step. */
export function exportSummary(data: LetterboxdImport) {
  const parts = [
    data.ratings.length && `${data.ratings.length} ratings`,
    data.likes.length && `${data.likes.length} liked films`,
    data.diary.length && `${data.diary.length} diary entries`,
    data.watchlist.length && `${data.watchlist.length} on your watchlist`
  ].filter(Boolean)
  return parts.join(' · ')
}

/** The four parts of an export the member can switch off before importing. */
export type ImportPart = 'ratings' | 'likes' | 'diary' | 'watchlist'
export type ImportParts = Record<ImportPart, boolean>
export const IMPORT_PARTS: { key: ImportPart; label: string; hint: string }[] = [
  { key: 'ratings', label: 'Ratings', hint: 'Your stars become liked it / didn’t / seen it, so-so' },
  { key: 'likes', label: 'Liked films', hint: 'A heart counts as liked it' },
  { key: 'diary', label: 'Diary', hint: 'The days you watched each film' },
  { key: 'watchlist', label: 'Watchlist', hint: 'Films you want to see (not ones you’ve seen)' }
]

/** Every part that has films is on to start with; empty parts stay off (there is nothing to send). */
export function defaultParts(data: LetterboxdImport): ImportParts {
  return { ratings: data.ratings.length > 0, likes: data.likes.length > 0, diary: data.diary.length > 0, watchlist: data.watchlist.length > 0 }
}

/** Only the parts left on are sent; the rest go as empty lists. */
export function selectParts(data: LetterboxdImport, parts: ImportParts): LetterboxdImport {
  return {
    ratings: parts.ratings ? data.ratings : [],
    likes: parts.likes ? data.likes : [],
    diary: parts.diary ? data.diary : [],
    watchlist: parts.watchlist ? data.watchlist : []
  }
}

/** True when at least one part that has films is switched on. */
export function anyPartOn(data: LetterboxdImport, parts: ImportParts) {
  return IMPORT_PARTS.some(({ key }) => parts[key] && data[key].length > 0)
}
