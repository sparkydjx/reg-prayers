const LOG_KEY = 'reg-prayers-mass-confession'

/** @typedef {'mass' | 'confession'} SacramentKind */

/**
 * @typedef {object} SacramentEntry
 * @property {string} key Unique id for this logged instance
 * @property {SacramentKind} kind Mass or Confession
 * @property {string} at ISO timestamp
 */

export const SACRAMENT_KINDS = /** @type {const} */ ({
  mass: {
    id: 'mass',
    title: 'Mass',
    logLabel: 'I attended Mass',
    confirmPrompt: 'Log this Mass at the time shown above?'
  },
  confession: {
    id: 'confession',
    title: 'Confession',
    logLabel: 'I went to Confession',
    confirmPrompt: 'Log this Confession at the time shown above?'
  }
})

/**
 * @param {unknown} value
 * @returns {value is SacramentKind}
 */
export function isSacramentKind(value) {
  return value === 'mass' || value === 'confession'
}

/**
 * @returns {SacramentEntry[]}
 */
export function listSacramentEntries() {
  return readEntries().slice().sort((a, b) => b.at.localeCompare(a.at) || b.key.localeCompare(a.key))
}

/**
 * @param {SacramentKind} kind
 * @param {Date} [when]
 * @returns {SacramentEntry}
 */
export function logSacrament(kind, when = new Date()) {
  const entry = {
    key: newEntryKey(),
    kind,
    at: when.toISOString()
  }
  const entries = readEntries()
  entries.push(entry)
  writeEntries(entries)
  return entry
}

/**
 * @param {string} key
 * @returns {boolean}
 */
export function removeSacramentEntry(key) {
  if (!key) return false
  const entries = readEntries()
  const next = entries.filter((entry) => entry.key !== key)
  if (next.length === entries.length) return false
  writeEntries(next)
  return true
}

export function clearSacramentLog() {
  writeEntries([])
}

/**
 * @param {Date} [now]
 */
export function getSacramentStats(now = new Date()) {
  const entries = listSacramentEntries()
  const monthKey = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`
  const yearKey = String(now.getFullYear())

  const massEntries = entries.filter((entry) => entry.kind === 'mass')
  const confessionEntries = entries.filter((entry) => entry.kind === 'confession')

  return {
    total: entries.length,
    massMonth: massEntries.filter((entry) => {
      const date = new Date(entry.at)
      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}` === monthKey
    }).length,
    confessionYear: confessionEntries.filter((entry) => String(new Date(entry.at).getFullYear()) === yearKey)
      .length,
    lastMass: massEntries[0] || null,
    lastConfession: confessionEntries[0] || null,
    entries
  }
}

/**
 * Local `datetime-local` value, down to the minute.
 * @param {Date} [date]
 */
export function toDatetimeLocalValue(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * @param {string} value
 * @returns {Date | null}
 */
export function parseDatetimeLocal(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

/**
 * @returns {SacramentEntry[]}
 */
function readEntries() {
  try {
    const parsed = JSON.parse(localStorage.getItem(LOG_KEY) || '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.filter(isSacramentEntry)
  } catch {
    return []
  }
}

/**
 * @param {SacramentEntry[]} entries
 */
function writeEntries(entries) {
  localStorage.setItem(LOG_KEY, JSON.stringify(entries))
}

/**
 * @param {unknown} value
 * @returns {value is SacramentEntry}
 */
function isSacramentEntry(value) {
  if (!value || typeof value !== 'object') return false
  const entry = /** @type {Record<string, unknown>} */ (value)
  return (
    typeof entry.key === 'string' &&
    Boolean(entry.key) &&
    isSacramentKind(entry.kind) &&
    typeof entry.at === 'string' &&
    !Number.isNaN(new Date(entry.at).getTime())
  )
}

function newEntryKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `sacrament-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

/**
 * @param {number} value
 */
function pad(value) {
  return String(value).padStart(2, '0')
}
