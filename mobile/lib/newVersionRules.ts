// When the app asks for a newer version of its own code, and when it offers one that it downloaded.

/** An app that is only brought back to the front asks again after this long. Every start asks anyway. */
export const ASK_EVERY_MS = 60 * 60 * 1000

/** A phone clock that was set back since counts as "long ago": else the app would wait until it had caught up. */
export function timeToAsk(asked: number, now: number): boolean {
  return now < asked || now - asked >= ASK_EVERY_MS
}

/**
 * False for a version that broke at its start on this phone. The phone never runs it again, but reports it as
 * downloaded at every start: "Restart" would change nothing, each time.
 */
export function runsHere(answer: { reason?: string }): boolean {
  return answer.reason !== 'updatePreviouslyFailed'
}
