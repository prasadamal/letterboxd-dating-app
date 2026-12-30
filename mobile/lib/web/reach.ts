type Sides = { top?: number; bottom?: number; left?: number; right?: number }

/** How far out a button's touch area goes (`hitSlop`), as the place of a child inside it. Null: not at all. */
export function reachOf(slop: number | Sides | null | undefined) {
  if (!slop) return null
  const { top = 0, bottom = 0, left = 0, right = 0 } = typeof slop === 'number' ? { top: slop, bottom: slop, left: slop, right: slop } : slop
  return top || bottom || left || right ? { top: -top || 0, bottom: -bottom || 0, left: -left || 0, right: -right || 0 } : null
}
