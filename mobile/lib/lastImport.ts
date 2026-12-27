// Keeps the last Letterboxd import's film list on the phone, one file per account, so "Your imported films"
// can be opened again later. Held in memory too, so the list screen can show it straight away.
import { File, Paths } from 'expo-file-system'
import { readSaved, type ImportedFilm, type SavedImport } from './importedFilms'

let memory: SavedImport | null = null

function fileFor(owner: string) {
  return new File(Paths.document, `letterboxd-import-${owner.replace(/[^a-zA-Z0-9-]/g, '')}.json`)
}

export function lastImportNow(owner: string | null | undefined): SavedImport | null {
  return owner && memory?.owner === owner ? memory : null
}

export async function loadLastImport(owner: string | null | undefined): Promise<SavedImport | null> {
  if (!owner) return null
  if (memory?.owner === owner) return memory
  try {
    const file = fileFor(owner)
    if (!file.exists) return null
    const saved = readSaved(JSON.parse(await file.text()), owner)
    // A newer import may have finished while the file was read: that one wins.
    if (memory?.owner === owner) return memory
    if (saved) memory = saved
    return saved
  } catch {
    return null
  }
}

/** Saving is best effort: the list is still shown from memory if the phone cannot write it. */
export function saveLastImport(owner: string, films: ImportedFilm[]): SavedImport {
  memory = { owner, savedAt: new Date().toISOString(), films }
  try {
    fileFor(owner).write(JSON.stringify(memory))
  } catch {
    // keep the in-memory copy
  }
  return memory
}

/** After a change from the list (a new answer, the watchlist), so reopening it shows the change. */
export function updateLastImport(owner: string, films: ImportedFilm[]) {
  if (memory?.owner !== owner) return
  memory = { ...memory, films }
  try {
    fileFor(owner).write(JSON.stringify(memory))
  } catch {
    // keep the in-memory copy
  }
}

/**
 * When the account leaves the phone: the list stays private to the account that made it. Takes every list there is, because a
 * sign-in that ended while the app was closed doesn't say any more whose it was.
 */
export function forgetLastImport() {
  memory = null
  try {
    for (const file of Paths.document.list()) if (/^letterboxd-import-.*\.json$/.test(file.name)) file.delete()
  } catch {
    // nothing to clean up
  }
}
