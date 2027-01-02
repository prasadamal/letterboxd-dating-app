/**
 * A link from outside the app that can't be read safely (a broken %-code, or absurdly long) opens the first screen
 * instead of an error. Pure, for tests; used by app/+native-intent.tsx.
 */
export function safeSystemPath(path: string): string {
  if (!path || path.length > 2048) return '/'
  try {
    // expo-router decodes every part, and would throw on a broken one.
    path.split(/[/?&=#]/).forEach((part) => decodeURIComponent(part.replace(/\+/g, ' ')))
    return path
  } catch {
    return '/'
  }
}

/**
 * A link someone shared (https://ariyoo.app/twotickets/…), which Android opens in the app in place of the web version: as
 * the app's own address, without the part the website needs. Every other link stays as it is. Which addresses come here at
 * all stands in app.json (android.intentFilters): only what people share. Google's answer page must never be among them, or
 * signing in through the browser would end in the app without its answer.
 */
export function withoutWebsite(link: string): string {
  const ours = /^https?:\/\/(?:www\.)?ariyoo\.app\/twotickets(?![^/?#])\/?(.*)$/is.exec(link)
  return ours ? `/${ours[1]}` : link
}
