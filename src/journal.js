const JOURNAL_KEY = 'reg-prayers-journal'

/**
 * @typedef {object} JournalEntry
 * @property {string} key Unique id for this logged instance
 * @property {string} id Stable devotion id (e.g. angelus, rosary-joyful)
 * @property {string} title Display title at the time of logging
 * @property {string} category Section id
 * @property {string} at ISO timestamp
 */

/**
 * @returns {JournalEntry[]}
 */
export function listEntries() {
  return readEntries().slice().sort((a, b) => b.at.localeCompare(a.at) || b.key.localeCompare(a.key))
}

/**
 * @param {string} devotionId
 * @returns {JournalEntry | undefined}
 */
export function latestEntry(devotionId) {
  return listEntries().find((entry) => entry.id === devotionId)
}

/**
 * @param {string} devotionId
 * @param {Date} [now]
 */
export function prayedToday(devotionId, now = new Date()) {
  const day = dayKey(now)
  return listEntries().some((entry) => entry.id === devotionId && dayKey(new Date(entry.at)) === day)
}

/**
 * @param {{ id: string, title: string, category: string }} devotion
 * @param {Date} [now]
 * @returns {JournalEntry}
 */
export function markPrayed(devotion, now = new Date()) {
  const entry = {
    key: newEntryKey(),
    id: devotion.id,
    title: devotion.title,
    category: devotion.category,
    at: now.toISOString()
  }
  const entries = readEntries()
  entries.push(entry)
  writeEntries(entries)
  return entry
}

/**
 * Removes one logged prayer by its unique key.
 * @param {string} key
 * @returns {boolean}
 */
export function removeEntry(key) {
  if (!key) return false
  const entries = readEntries()
  const next = entries.filter((entry) => entry.key !== key)
  if (next.length === entries.length) return false
  writeEntries(next)
  return true
}

/**
 * Removes the most recent entry for a devotion from today (local calendar day).
 * @param {string} devotionId
 * @param {Date} [now]
 * @returns {boolean} Whether an entry was removed
 */
export function unmarkPrayedToday(devotionId, now = new Date()) {
  const day = dayKey(now)
  const entries = readEntries()
  let removeAt = -1
  for (let i = entries.length - 1; i >= 0; i -= 1) {
    const entry = entries[i]
    if (entry.id === devotionId && dayKey(new Date(entry.at)) === day) {
      removeAt = i
      break
    }
  }
  if (removeAt < 0) return false
  entries.splice(removeAt, 1)
  writeEntries(entries)
  return true
}

export function clearJournal() {
  writeEntries([])
}

/**
 * @param {Date} [now]
 */
export function getStats(now = new Date()) {
  const entries = listEntries()
  const today = dayKey(now)
  const weekStart = startOfLocalWeek(now)
  const monthKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`

  const todayCount = entries.filter((entry) => dayKey(new Date(entry.at)) === today).length
  const weekCount = entries.filter((entry) => new Date(entry.at) >= weekStart).length
  const monthCount = entries.filter((entry) => {
    const date = new Date(entry.at)
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}` === monthKey
  }).length

  /** @type {Record<string, { id: string, title: string, category: string, count: number }>} */
  const byDevotionMap = {}
  /** @type {Record<string, number>} */
  const byCategory = {}

  for (const entry of entries) {
    byCategory[entry.category] = (byCategory[entry.category] || 0) + 1
    const existing = byDevotionMap[entry.id]
    if (existing) {
      existing.count += 1
      existing.title = entry.title
    } else {
      byDevotionMap[entry.id] = {
        id: entry.id,
        title: entry.title,
        category: entry.category,
        count: 1
      }
    }
  }

  const byDevotion = Object.values(byDevotionMap).sort((a, b) => b.count - a.count || a.title.localeCompare(b.title))

  return {
    total: entries.length,
    today: todayCount,
    week: weekCount,
    month: monthCount,
    streak: currentStreak(entries, now),
    byCategory,
    byDevotion,
    recent: entries.slice(0, 40)
  }
}

/**
 * @param {string | number | Date} value
 * @param {Intl.DateTimeFormatOptions} [options]
 */
export function formatWhen(value, options) {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString(undefined, options || {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  })
}

/**
 * @param {string | number | Date} value
 */
export function formatClock(value) {
  return formatWhen(value, { hour: 'numeric', minute: '2-digit' })
}

/**
 * @returns {JournalEntry[]}
 */
function readEntries() {
  try {
    const parsed = JSON.parse(localStorage.getItem(JOURNAL_KEY) || '[]')
    if (!Array.isArray(parsed)) return []
    const loose = parsed.filter(isLooseEntry)
    let changed = false
    const entries = loose.map((entry, index) => {
      if (typeof entry.key === 'string' && entry.key) return /** @type {JournalEntry} */ (entry)
      changed = true
      return {
        key: `${entry.at}-${entry.id}-${index}`,
        id: entry.id,
        title: entry.title,
        category: entry.category,
        at: entry.at
      }
    })
    if (changed) writeEntries(entries)
    return entries
  } catch {
    return []
  }
}

function newEntryKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `entry-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

/**
 * @param {JournalEntry[]} entries
 */
function writeEntries(entries) {
  localStorage.setItem(JOURNAL_KEY, JSON.stringify(entries))
}

/**
 * @param {unknown} value
 * @returns {value is Omit<JournalEntry, 'key'> & { key?: string }}
 */
function isLooseEntry(value) {
  if (!value || typeof value !== 'object') return false
  const entry = /** @type {Record<string, unknown>} */ (value)
  return (
    typeof entry.id === 'string' &&
    typeof entry.title === 'string' &&
    typeof entry.category === 'string' &&
    typeof entry.at === 'string'
  )
}

/**
 * @param {Date} date
 */
function dayKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * Local week starting Sunday (matches typical US calendars).
 * @param {Date} date
 */
function startOfLocalWeek(date) {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  start.setDate(start.getDate() - start.getDay())
  start.setHours(0, 0, 0, 0)
  return start
}

/**
 * Consecutive local days ending today (or yesterday if nothing yet today) with ≥1 prayer.
 * @param {JournalEntry[]} entries
 * @param {Date} now
 */
function currentStreak(entries, now) {
  if (!entries.length) return 0
  /** @type {Set<string>} */
  const days = new Set(entries.map((entry) => dayKey(new Date(entry.at))))
  let cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (!days.has(dayKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1)
    if (!days.has(dayKey(cursor))) return 0
  }
  let streak = 0
  while (days.has(dayKey(cursor))) {
    streak += 1
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

/**
 * @param {number} value
 */
function pad(value) {
  return String(value).padStart(2, '0')
}
