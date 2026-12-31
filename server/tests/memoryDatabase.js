// An in-memory stand-in for the database, for tests of what the services write and refuse: rows per table, and the
// filters of supabase-js as PostgREST applies them. Not a test itself (run-tests.mjs only runs *.test.js).

const text = (value) => (value === null || value === undefined ? null : String(value))
const OPS = {
  eq: (a, b) => a !== null && a !== undefined && text(a) === text(b),
  neq: (a, b) => a !== null && a !== undefined && text(a) !== text(b),
  is: (a, b) => (a ?? null) === b,
  gt: (a, b) => a !== null && a !== undefined && a > b,
  gte: (a, b) => a !== null && a !== undefined && a >= b,
  lt: (a, b) => a !== null && a !== undefined && a < b,
  lte: (a, b) => a !== null && a !== undefined && a <= b,
  in: (a, b) => b.some((value) => text(value) === text(a)),
  ilike: (a, b) => text(a)?.toLowerCase() === String(b).replace(/\\/g, '').toLowerCase()
}

/** 'a.eq.1,and(b.eq.2,c.eq.3)' as a test of a row: true when any part holds. */
export function anyOf(filter) {
  const parts = []
  let depth = 0
  let part = ''
  for (const char of filter) {
    if (char === ',' && !depth) { parts.push(part); part = ''; continue }
    if (char === '(') depth++
    if (char === ')') depth--
    part += char
  }
  parts.push(part)
  const test = (one) => {
    const both = /^and\((.*)\)$/.exec(one)
    if (both) return (row) => both[1].split(',').every((inner) => test(inner)(row))
    const [column, op, ...value] = one.split('.')
    return (row) => OPS[op](row[column], value.join('.') === 'null' ? null : value.join('.'))
  }
  const tests = parts.map(test)
  return (row) => tests.some((holds) => holds(row))
}

/**
 * Puts `tables` ({ users: [...], … }) in the place of the database until `restore()`. `fail(table, op)` may return an
 * error for a request instead; `log` holds every request made.
 */
export function useMemoryDatabase(supabase, tables, { fail = () => null, rpc = async () => ({ data: [], error: null }) } = {}) {
  const db = Object.fromEntries(Object.entries(tables).map(([name, rows]) => [name, rows.map((row) => ({ ...row }))]))
  const original = { from: supabase.from, rpc: supabase.rpc }
  const log = []
  let nextId = 1

  supabase.from = (table) => {
    const rows = () => (db[table] ||= [])
    const filters = []
    const sorts = []
    let op = 'select'
    let values = null
    let options = {}
    let range = null
    let headOnly = false
    const embedded = {}
    const inside = (name) => (embedded[name] ||= { sort: null, limit: Infinity })
    const shown = (row) => {
      const copy = { ...row }
      for (const [name, { sort, limit }] of Object.entries(embedded)) {
        const list = [...(copy[name] || [])]
        if (sort) list.sort((a, b) => (a[sort[0]] < b[sort[0]] ? -1 : a[sort[0]] > b[sort[0]] ? 1 : 0) * (sort[1] ? 1 : -1))
        copy[name] = list.slice(0, limit)
      }
      return copy
    }

    const run = () => {
      log.push({ table, op, values })
      const error = fail(table, op)
      if (error) return { data: null, count: null, error }
      if (op === 'insert' || op === 'upsert') {
        const keys = options.onConflict?.split(',')
        const written = []
        for (const value of [values].flat()) {
          const existing = keys && rows().find((row) => keys.every((key) => text(row[key]) === text(value[key])))
          if (existing && options.ignoreDuplicates) continue
          if (existing) written.push(Object.assign(existing, value))
          else {
            const row = { id: `row-${nextId++}`, created_at: new Date().toISOString(), ...value }
            rows().push(row)
            written.push(row)
          }
        }
        return { data: written.map((row) => ({ ...row })), count: null, error: null }
      }
      let hit = rows().filter((row) => filters.every((holds) => holds(row)))
      if (op === 'update') hit.forEach((row) => Object.assign(row, values))
      if (op === 'delete') db[table] = rows().filter((row) => !hit.includes(row))
      for (const [column, ascending] of [...sorts].reverse()) {
        hit = [...hit].sort((a, b) => (a[column] < b[column] ? -1 : a[column] > b[column] ? 1 : 0) * (ascending ? 1 : -1))
      }
      const count = hit.length
      if (range) hit = hit.slice(range[0], range[1] + 1)
      return { data: headOnly ? null : hit.map(shown), count, error: null }
    }
    const one = async (needed) => {
      const { data, error } = run()
      if (error) return { data: null, error }
      if (needed && data.length !== 1) return { data: null, error: { code: 'PGRST116', message: `${data.length} rows` } }
      return { data: data[0] ?? null, error: null }
    }
    const query = {
      select(_columns, { head = false } = {}) { headOnly = head; return query },
      insert(value) { op = 'insert'; values = value; return query },
      upsert(value, given = {}) { op = 'upsert'; values = value; options = given; return query },
      update(value) { op = 'update'; values = value; return query },
      delete() { op = 'delete'; return query },
      or(filter) { filters.push(anyOf(filter)); return query },
      not(column, name, value) { filters.push((row) => !OPS[name](row[column], value)); return query },
      // An order or limit of an embedded table ("each chat with its latest message") is about the rows inside a row.
      order(column, { ascending = true, referencedTable } = {}) { if (referencedTable) inside(referencedTable).sort = [column, ascending]; else sorts.push([column, ascending]); return query },
      limit(n, { referencedTable } = {}) { if (referencedTable) inside(referencedTable).limit = n; else range = [0, n - 1]; return query },
      range(from, to) { range = [from, to]; return query },
      abortSignal() { return query },
      maybeSingle: () => one(false),
      single: () => one(true),
      then: (resolve, reject) => Promise.resolve().then(run).then(resolve, reject)
    }
    for (const [name, holds] of Object.entries(OPS)) {
      query[name] = (column, value) => (filters.push((row) => holds(row[column], value)), query)
    }
    return query
  }
  supabase.rpc = rpc
  return { db, log, restore: () => Object.assign(supabase, original) }
}
