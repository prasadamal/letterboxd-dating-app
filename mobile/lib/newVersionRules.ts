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

/**
 * True for the version that is running. A start that waits for a new version runs it at once, and the phone still
 * reports it as downloaded: a restart would change nothing.
 */
export const runsAlready = (downloaded: string | undefined, running: string | null) =>
  Boolean(downloaded) && downloaded?.toLowerCase() === running?.toLowerCase()

/**
 * False for a version made for a build with other phone code. The phone never runs one, but reports it as downloaded.
 * Expo's server doesn't send any; this is for the day it does.
 */
export function fitsBuild(made: object | undefined, build: string | null) {
  const madeFor = made && 'runtimeVersion' in made ? made.runtimeVersion : null
  return !madeFor || !build || madeFor === build
}

/**
 * Whether Today has room for the line above the film while the ten are being rated: a screen of that height, without
 * Android's bars, at that text size. Where it hasn't, the film's card would end up under the four answers (tried on 360 x
 * 640 with 130 % text), and the line takes the heading's place instead.
 */
export const roomForLine = (height: number, fontScale: number) => height >= 470 + 180 * fontScale
