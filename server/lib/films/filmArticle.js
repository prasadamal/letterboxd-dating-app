// What the box at the top of a film's article on English Wikipedia says: who made it, when it comes out, its language.
// For a film just announced this is filled in first, and its cast stands in billing order. Only these facts are read,
// never the article's words. Pure functions: lib/films/announcedFilms.js fetches the text.

/** The text between the braces of the first template with this name ("Infobox film"), or null. */
export function templateText(text, name) {
  const start = new RegExp(`\\{\\{\\s*${name}\\b`, 'i').exec(text)?.index
  if (start === undefined) return null
  let depth = 0
  for (let i = start; i < text.length - 1; i += 1) {
    const two = text.slice(i, i + 2)
    if (two === '{{') { depth += 1; i += 1 }
    else if (two === '}}') {
      depth -= 1
      if (!depth) return text.slice(start + 2, i)
      i += 1
    }
  }
  return null
}

/** The parts of a template, cut at the bars that are its own and not those of a link or a template inside. */
export function templateParts(inside) {
  const parts = ['']
  let depth = 0
  for (let i = 0; i < inside.length; i += 1) {
    const two = inside.slice(i, i + 2)
    if (two === '{{' || two === '[[') depth += 1
    if (two === '}}' || two === ']]') depth -= 1
    if (['{{', '[[', '}}', ']]'].includes(two)) { parts[parts.length - 1] += two; i += 1; continue }
    if (inside[i] === '|' && depth === 0) parts.push('')
    else parts[parts.length - 1] += inside[i]
  }
  return parts
}

function fieldsOf(inside) {
  const fields = {}
  for (const part of templateParts(inside).slice(1)) {
    const at = part.indexOf('=')
    if (at > 0) fields[part.slice(0, at).trim().toLowerCase()] = part.slice(at + 1).trim()
  }
  return fields
}

const plain = (text) =>
  text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<ref\b[^>]*\/>/gi, '')
    .replace(/<ref\b[^>]*>[\s\S]*?<\/ref>/gi, '')

// Written as a template although it is one sign: Ajay{{ndash}}Atul.
const SIGNS = [[/\{\{\s*(?:ndash|en ?dash|dash|–)\s*\}\}|&ndash;/gi, '–'], [/\{\{\s*'\s*\}\}/g, "'"], [/\{\{\s*(?:nbsp|sp|spaces)\s*(?:\|\s*\d*\s*)?\}\}|&nbsp;/gi, ' ']]
const LISTS = /^(ubl|ubil|unbulleted ?list|plain ?list|flat ?list|hlist|cast ?listing|collapsible ?list)\b/i
const KEPT = /^(nowrap|nobold|small|smaller|sortname|ill|interlanguage link|lang)\b/i

// Templates that hold names are opened, all others (notes, citations, flags) go. From the inside out.
function openTemplates(text) {
  let out = SIGNS.reduce((words, [written, sign]) => words.replace(written, sign), text)
  for (let round = 0; round < 6 && out.includes('{{'); round += 1) {
    out = out.replace(/\{\{([^{}]*)\}\}/g, (_all, inside) => {
      // Of a link with a label the bar is no cut: [[Ajay (actor)|Ajay]].
      const [name, ...parts] = templateParts(inside)
      const given = parts.filter((part) => !/^\s*[a-z_]+\d*\s*=/i.test(part))
      if (LISTS.test(name.trim())) return `\n${parts.filter((part) => !/^\s*(class|style|title|expand|framestyle|titlestyle|liststyle)\s*=/i.test(part)).map((part) => part.replace(/^\s*\d+\s*=/, '')).join('\n')}\n`
      if (!KEPT.test(name.trim())) return ''
      if (/^sortname/i.test(name.trim())) return `${given[0] || ''} ${given[1] || ''}`
      if (/^lang/i.test(name.trim())) return given[1] || ''
      return given[0] || ''
    })
  }
  return out
}

const NAME = /^[\p{Lu}\p{Lt}\p{Lo}\p{N}][\p{L}\p{M}\p{N}.'’–\- ]*$/u
/** The names in a field, in their order: lists, links and line breaks opened, notes and roles taken off. */
export function namesIn(value, max = 5) {
  const names = openTemplates(plain(value || ''))
    .replace(/\[\[(?:[^[\]|]*\|)?([^[\]|]*)\]\]/g, '$1')
    .replace(/<\/?(div|span|small|nowiki|i|b)\b[^>]*>/gi, '')
    .split(/<br\s*\/?>|\n|\s\*\s|^\*|;/i)
    // "Mohanlal, Mammootty" in one line; "Robert Downey, Jr." is one person.
    .flatMap((line) => line.replace(/,\s*(Jr|Sr)\b/g, ' $1').split(/,|\s&\s|\sand\s/))
    .map((name) => name.replace(/\([^)]*\)/g, ' ').replace(/'{2,}/g, '').replace(/^[*•\s]+/, '').replace(/\s+/g, ' ').trim())
    .filter((name) => NAME.test(name) && name.length >= 2 && name.length <= 60 && name.split(' ').length <= 6)
    .filter((name) => !/^(see below|tba|tbd|various|songs?|score|background score|n\/a)$/i.test(name))
  return [...new Set(names)].slice(0, max)
}

const two = (n) => String(n).padStart(2, '0')
/** The first release in {{Film date|2027|4|14|India|…}}, as exactly as it says (2027-04-14, 2027-04, 2027), or null. */
export function releaseIn(value) {
  const text = plain(value || '')
  const dates = []
  for (const name of ['film date', 'start date', 'release date', 'film release date']) {
    const inside = templateText(text, name)
    if (!inside) continue
    const parts = templateParts(inside).slice(1).filter((part) => !/^\s*[a-z_]+\d*\s*=/i.test(part)).map((part) => part.trim())
    // Year, month, day and place, again and again. A date known only in part ends the list ("2027", "2027|4").
    for (let i = 0; i < parts.length; i += 4) {
      const [year, month, day] = parts.slice(i, i + 3).map((part) => (/^\d{1,4}$/.test(part) ? Number(part) : null))
      if (!year || year < 1870 || year > 2100) break
      dates.push(month >= 1 && month <= 12 ? (day >= 1 && day <= 31 ? `${year}-${two(month)}-${two(day)}` : `${year}-${two(month)}`) : String(year))
    }
  }
  return dates.sort((a, b) => (`${a}-99-99`.slice(0, 10) < `${b}-99-99`.slice(0, 10) ? -1 : 1))[0] || null
}

/** `{ directors, actors, music, language, out_on }` from an article's first section, or null when it has no film box. */
export function readArticle(text) {
  const box = templateText(plain(String(text || '')), 'infobox film')
  if (!box) return null
  const fields = fieldsOf(box)
  return {
    directors: namesIn(fields.director, 3),
    actors: namesIn(fields.starring, 5),
    music: namesIn(fields.music, 2),
    language: namesIn(fields.language, 1)[0]?.replace(/ language$/i, '') || null,
    out_on: releaseIn(fields.released)
  }
}

/** An article's title without what tells it from others: "Spirit (2027 film)" is "Spirit". */
export const articleFilmTitle = (title) => String(title || '').replace(/\s*\((?:[^()]*\s)?(?:film|movie)\)$/i, '').trim()
