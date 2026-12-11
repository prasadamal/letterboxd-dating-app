// Each card in a swipe deck gets its own drag position. A card that flies off keeps its off-screen
// position until React removes it, so it can never snap back to the centre for a frame (the "film
// vanishes, then flashes back" glitch). The next card starts from its own position, already at rest.
// Positions of films that have left the deck are dropped, so a film that comes back (a failed save,
// or Undo) starts at rest too.
export type DeckId = number | string

export function createPositionStore<V>(make: () => V) {
  const values = new Map<DeckId, V>()
  return {
    get(id: DeckId): V {
      let value = values.get(id)
      if (!value) {
        value = make()
        values.set(id, value)
      }
      return value
    },
    /** Forget every position except those of the films still in the deck. */
    keepOnly(ids: Iterable<DeckId>) {
      const keep = new Set(ids)
      for (const id of [...values.keys()]) if (!keep.has(id)) values.delete(id)
    },
    has(id: DeckId) {
      return values.has(id)
    }
  }
}
