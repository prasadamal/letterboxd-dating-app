// How far a finger has carried a card. React Native counts a drag from the moment the card takes it over, and a busy
// phone may hand over the finger's whole way in one piece: a quick swipe then counted as nothing, and the card jumped
// back. This counts from where the finger came down.
type Gesture = { dx: number; dy: number }

export function cardDrag() {
  let before = { x: 0, y: 0 }
  return {
    /** The card takes the drag over; `g` is the finger's way so far. */
    take(g: Gesture) {
      before = { x: g.dx, y: g.dy }
    },
    moved: (g: Gesture) => ({ x: before.x + g.dx, y: before.y + g.dy })
  }
}
