// A small Markdown reader for our own legal documents (docs/legal/*.md): headings, paragraphs, bullet
// lists, **bold** and trailing-two-space line breaks. It returns plain data, never HTML, so the page
// renders it as React elements and nothing in the file can inject markup.

/** Splits a line into text and bold runs: [{ text, bold }]. */
export function inlineRuns(line) {
  const runs = []
  const parts = String(line).split('**')
  parts.forEach((text, i) => {
    if (!text) return
    // An unmatched ** stays as text rather than bolding the rest of the line.
    const bold = i % 2 === 1 && i < parts.length - 1
    runs.push({ text: bold || i % 2 === 0 ? text : `**${text}`, bold })
  })
  return runs
}

/**
 * Blocks of a Markdown document: { type: 'h1' | 'h2' | 'p' | 'ul', lines?: string[], items?: string[] }.
 * A paragraph keeps its lines so a trailing two-space break can become a line break.
 */
export function markdownBlocks(source) {
  const blocks = []
  let paragraph = null
  let list = null
  const close = () => {
    paragraph = null
    list = null
  }
  for (const raw of String(source).replace(/\r\n?/g, '\n').split('\n')) {
    const line = raw.replace(/\s+$/, '')
    if (!line.trim()) {
      close()
      continue
    }
    const heading = /^(#{1,2})\s+(.*)$/.exec(line)
    if (heading) {
      close()
      blocks.push({ type: heading[1].length === 1 ? 'h1' : 'h2', text: heading[2].trim() })
      continue
    }
    const item = /^\s*[-*]\s+(.*)$/.exec(line)
    if (item) {
      paragraph = null
      if (!list) {
        list = { type: 'ul', items: [] }
        blocks.push(list)
      }
      list.items.push(item[1].trim())
      continue
    }
    list = null
    if (!paragraph) {
      paragraph = { type: 'p', lines: [] }
      blocks.push(paragraph)
    }
    paragraph.lines.push(line.trim())
  }
  return blocks
}
