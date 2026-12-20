// Sign-up asks for age: TwoTickets is 18+. Pure, so the rule is tested on its own (tests/signupAge.test.cjs).
export const MIN_AGE = 18
export const MAX_AGE = 100

/** '' when the age is fine, else what to tell the person. */
export function ageProblem(age: string): string {
  const text = age.trim()
  if (!text) return 'Add your age.'
  const n = Number(text)
  if (!Number.isInteger(n) || n <= 0 || n > MAX_AGE) return 'Enter your age in years.'
  if (n < MIN_AGE) return 'TwoTickets is for people 18 and over.'
  return ''
}
