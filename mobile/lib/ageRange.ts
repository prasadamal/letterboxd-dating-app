// "Who you'd like to meet": the ages typed in Settings, made into a range the server accepts. TwoTickets is
// 18+, so nobody younger can be asked for, and a range typed the wrong way round is turned round.
export const YOUNGEST = 18
export const OLDEST = 100

function clamp(typed: string, fallback: number) {
  const age = Math.round(Number(typed))
  return Number.isFinite(age) && age > 0 ? Math.min(OLDEST, Math.max(YOUNGEST, age)) : fallback
}

export function ageRange(min: string, max: string): { minAge: number; maxAge: number } {
  const a = clamp(min, YOUNGEST)
  const b = clamp(max, 99)
  return { minAge: Math.min(a, b), maxAge: Math.max(a, b) }
}
