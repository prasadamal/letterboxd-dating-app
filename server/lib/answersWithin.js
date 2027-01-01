/** What `promise` brings, or null once `ms` have passed: nobody waits longer than that, and the work goes on. */
export function answersWithin(promise, ms) {
  let timer
  const late = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), ms)
  })
  return Promise.race([promise, late]).finally(() => clearTimeout(timer))
}
