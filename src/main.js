import './style.css'
import { registerSW } from 'virtual:pwa-register'
import {
  categoryForDevotion,
  getDevotion,
  isDevotionCategory,
  isSection,
  listDevotions,
  prayers,
  sections
} from './data/prayers.js'
import {
  clearJournal,
  formatWhen,
  getStats,
  markPrayed,
  prayedTodayIds,
  removeEntry,
  wasPrayedToday
} from './journal.js'
import {
  SACRAMENT_KINDS,
  clearSacramentLog,
  getSacramentStats,
  isSacramentKind,
  logSacrament,
  parseDatetimeLocal,
  removeSacramentEntry,
  toDatetimeLocalValue
} from './sacraments.js'

const DATA_EDIT_KEY = 'reg-prayers-data-edit'
const SACRAMENT_EDIT_KEY = 'reg-prayers-mass-confession-edit'
import { leaveRosary, mountChaplet, mountMichaelChaplet, mountRosary } from './rosary.js'

registerSW({ immediate: true })

const app = document.querySelector('#app')
const LANG_KEY = 'reg-prayers-lang'
const SECTION_KEY = 'reg-prayers-section'

function currentLang() {
  const saved = localStorage.getItem(LANG_KEY)
  return saved === 'la' || saved === 'both' ? saved : 'en'
}

/**
 * @returns {import('./data/prayers.js').AppSection}
 */
function currentSection() {
  const hash = location.hash.replace(/^#/, '')
  if (isSection(hash)) return hash
  const saved = localStorage.getItem(SECTION_KEY)
  if (saved === 'data' || saved === 'mass-confession') return saved
  return isDevotionCategory(saved || '')
    ? /** @type {import('./data/prayers.js').DevotionCategory} */ (saved)
    : 'prayers'
}

/**
 * @param {{ summary?: string, latinSummary?: string }} devotion
 * @param {'en' | 'la' | 'both'} [lang]
 */
function summaryMarkup(devotion, lang = 'en') {
  if (!devotion.summary) return ''
  const english = `<p class="devotion-summary">${escapeHtml(devotion.summary)}</p>`
  if (lang === 'en' || !devotion.latinSummary) return english
  const latin = `<p class="devotion-summary">${escapeHtml(devotion.latinSummary)}</p>`
  if (lang === 'la') return latin
  return `<div class="bilingual devotion-summary-pair"><div>${english}</div><div>${latin}</div></div>`
}

/**
 * @param {{ id: string, title: string, category?: string, activeSet?: { title?: string, label?: string } }} devotion
 */
function journalMeta(devotion) {
  const category = devotion.category || categoryForDevotion(devotion.id)
  const detail = devotion.activeSet?.title || devotion.activeSet?.label
  const title = detail ? `${devotion.title} · ${detail}` : devotion.title
  return { id: devotion.id, title, category }
}

function escapeHtml(value) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function celticCrossMark() {
  return `
    <svg class="brand-mark" viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <circle cx="32" cy="28" r="18" fill="none" stroke="currentColor" stroke-width="3"/>
      <path fill="currentColor" d="M29 6h6v52h-6z"/>
      <path fill="currentColor" d="M14 25h36v6H14z"/>
      <circle cx="32" cy="28" r="5" fill="none" stroke="#b08d3a" stroke-width="2"/>
    </svg>
  `
}

function formatText(value) {
  return escapeHtml(value)
    .split('\n')
    .map((line) => `<span class="verse">${line}</span>`)
    .join('')
}

function sectionLabel(sectionId) {
  return sections.find((section) => section.id === sectionId)?.label || 'Prayers'
}

function tabNav(activeSection) {
  const buttons = sections
    .map(
      (section) => `
        <button
          type="button"
          role="tab"
          class="tab"
          data-section="${section.id}"
          aria-selected="${section.id === activeSection}"
        >
          ${escapeHtml(section.label)}
        </button>
      `
    )
    .join('')

  return `
    <div class="tabs" role="tablist" aria-label="Library sections">
      ${buttons}
    </div>
  `
}

function bindSectionTabs() {
  app.querySelectorAll('[data-section]').forEach((button) => {
    button.addEventListener('click', () => {
      const section = button.getAttribute('data-section')
      localStorage.setItem(SECTION_KEY, section)
      location.hash = section
    })
  })
}

function renderHome(sectionId = currentSection()) {
  leaveRosary()
  if (sectionId === 'data') {
    renderData()
    return
  }
  if (sectionId === 'mass-confession') {
    renderMassConfession()
    return
  }

  localStorage.setItem(SECTION_KEY, sectionId)
  const title = sectionLabel(sectionId)

  const prayedIds = prayedTodayIds()
  const items = listDevotions(sectionId)
    .map((devotion) => {
      const prayed = wasPrayedToday(devotion.id, prayedIds)
      return `
        <li>
          <button type="button" data-devotion="${devotion.id}"${prayed ? ' class="prayer-prayed"' : ''}>
            <span class="prayer-title-row">
              <span>${escapeHtml(devotion.title)}</span>
              ${prayed ? '<span class="prayed-today">Prayed today</span>' : ''}
            </span>
            ${
              devotion.summary
                ? `<span class="prayer-summary">${escapeHtml(devotion.summary)}</span>`
                : ''
            }
          </button>
        </li>
      `
    })
    .join('')

  app.innerHTML = `
    <main class="app">
      <header class="brand">
        ${celticCrossMark()}
        <p class="brand-eyebrow">Celtic Abbey · Anno Domini M</p>
        <h1 class="brand-title">${escapeHtml(title)}</h1>
      </header>
      ${tabNav(sectionId)}
      <ul class="prayer-list">${items || `<li class="empty">Nothing in this section yet.</li>`}</ul>
    </main>
  `

  bindSectionTabs()

  app.querySelectorAll('[data-devotion]').forEach((button) => {
    button.addEventListener('click', () => {
      location.hash = button.getAttribute('data-devotion')
    })
  })
}

function prayedControl() {
  return `
    <div class="prayed">
      <button type="button" class="prayed-btn" id="prayed-btn" aria-expanded="false" aria-controls="prayed-confirm">
        <span class="prayed-label">I prayed this</span>
      </button>
      <div class="prayed-confirm" id="prayed-confirm" hidden>
        <p class="prayed-confirm-prompt">Mark this prayer as prayed now? The timestamp is saved under Data.</p>
        <div class="prayed-confirm-actions">
          <button type="button" class="prayed-confirm-yes" id="prayed-confirm-yes">Confirm</button>
          <button type="button" class="prayed-confirm-no" id="prayed-confirm-no">Cancel</button>
        </div>
      </div>
    </div>
  `
}

/**
 * @param {{ id: string, title: string, category?: string, activeSet?: { title?: string, label?: string } }} devotion
 */
function bindPrayedControl(devotion) {
  const button = app.querySelector('#prayed-btn')
  const confirm = app.querySelector('#prayed-confirm')
  const confirmYes = app.querySelector('#prayed-confirm-yes')
  const confirmNo = app.querySelector('#prayed-confirm-no')
  if (
    !(button instanceof HTMLButtonElement) ||
    !(confirm instanceof HTMLElement) ||
    !(confirmYes instanceof HTMLButtonElement) ||
    !(confirmNo instanceof HTMLButtonElement)
  ) {
    return
  }

  const closeConfirm = () => {
    confirm.hidden = true
    button.setAttribute('aria-expanded', 'false')
  }

  const openConfirm = () => {
    confirm.hidden = false
    button.setAttribute('aria-expanded', 'true')
    confirmYes.focus()
  }

  button.addEventListener('click', () => {
    if (confirm.hidden) openConfirm()
    else closeConfirm()
  })

  confirmNo.addEventListener('click', () => {
    closeConfirm()
    button.focus()
  })

  confirmYes.addEventListener('click', () => {
    markPrayed(journalMeta(devotion))
    closeConfirm()
    button.focus()
  })
}

function dataEditMode() {
  return localStorage.getItem(DATA_EDIT_KEY) === '1'
}

function renderData() {
  leaveRosary()
  localStorage.setItem(SECTION_KEY, 'data')
  const stats = getStats()
  const editing = dataEditMode()
  const categoryRows = sections
    .filter((section) => isDevotionCategory(section.id))
    .map((section) => {
      const count = stats.byCategory[section.id] || 0
      return `
        <li>
          <span>${escapeHtml(section.label)}</span>
          <strong>${count}</strong>
        </li>
      `
    })
    .join('')

  const topRows = stats.byDevotion.length
    ? stats.byDevotion
        .slice(0, 12)
        .map(
          (item) => `
            <li>
              <button type="button" data-devotion="${escapeHtml(item.id)}">${escapeHtml(item.title)}</button>
              <strong>${item.count}</strong>
            </li>
          `
        )
        .join('')
    : `<li class="empty">No prayers logged yet.</li>`

  const recentRows = stats.recent.length
    ? stats.recent
        .map((entry) => {
          const remove = editing
            ? `<button type="button" class="entry-remove" data-remove-entry="${escapeHtml(entry.key)}" aria-label="Remove ${escapeHtml(entry.title)} on ${escapeHtml(formatWhen(entry.at))}">Remove</button>`
            : ''
          return `
            <li class="${editing ? 'data-entry--editing' : ''}">
              <button type="button" data-devotion="${escapeHtml(entry.id)}">${escapeHtml(entry.title)}</button>
              <div class="data-entry-meta">
                <time datetime="${escapeHtml(entry.at)}">${escapeHtml(formatWhen(entry.at))}</time>
                ${remove}
              </div>
            </li>
          `
        })
        .join('')
    : `<li class="empty">No prayers in the last 24 hours.</li>`

  app.innerHTML = `
    <main class="app">
      <header class="brand">
        ${celticCrossMark()}
        <p class="brand-eyebrow">Celtic Abbey · Anno Domini M</p>
        <h1 class="brand-title">Data</h1>
      </header>
      ${tabNav('data')}
      <p class="data-lead">A quiet ledger of the prayers you mark as said.</p>
      <section class="stats-grid" aria-label="Summary">
        <div class="stat">
          <p class="stat-value">${stats.total}</p>
          <p class="stat-label">All time</p>
        </div>
        <div class="stat">
          <p class="stat-value">${stats.today}</p>
          <p class="stat-label">Today</p>
        </div>
        <div class="stat">
          <p class="stat-value">${stats.week}</p>
          <p class="stat-label">This week</p>
        </div>
        <div class="stat">
          <p class="stat-value">${stats.month}</p>
          <p class="stat-label">This month</p>
        </div>
        <div class="stat stat--wide">
          <p class="stat-value">${stats.streak}</p>
          <p class="stat-label">Day streak</p>
        </div>
      </section>
      <section class="data-block">
        <h2>By section</h2>
        <ul class="data-list data-list--counts">${categoryRows}</ul>
      </section>
      <section class="data-block">
        <h2>Most prayed</h2>
        <ul class="data-list data-list--counts">${topRows}</ul>
      </section>
      <section class="data-block">
        <div class="data-block-head">
          <h2>Recent</h2>
          <div class="data-confirm">
            <button type="button" class="edit-toggle" id="toggle-data-edit"${stats.recent.length ? '' : ' disabled'} aria-pressed="${editing}" aria-expanded="false" aria-controls="edit-confirm">
              ${editing ? 'Done' : 'Edit'}
            </button>
            <div class="prayed-confirm data-confirm-panel" id="edit-confirm" hidden>
              <p class="prayed-confirm-prompt">${
                editing
                  ? 'Finish editing recent entries?'
                  : 'Show remove controls for recent entries?'
              }</p>
              <div class="prayed-confirm-actions">
                <button type="button" class="prayed-confirm-yes" id="edit-confirm-yes">Confirm</button>
                <button type="button" class="prayed-confirm-no" id="edit-confirm-no">Cancel</button>
              </div>
            </div>
          </div>
        </div>
        <ul class="data-list data-list--recent">${recentRows}</ul>
      </section>
      <div class="data-actions">
        <div class="data-confirm data-confirm--block">
          <button type="button" class="danger" id="clear-journal"${stats.total ? '' : ' disabled'} aria-expanded="false" aria-controls="clear-confirm">Clear prayer history</button>
          <div class="prayed-confirm data-confirm-panel" id="clear-confirm" hidden>
            <p class="prayed-confirm-prompt">Clear all prayer timestamps from this device?</p>
            <div class="prayed-confirm-actions">
              <button type="button" class="prayed-confirm-yes" id="clear-confirm-yes">Confirm</button>
              <button type="button" class="prayed-confirm-no" id="clear-confirm-no">Cancel</button>
            </div>
          </div>
        </div>
      </div>
    </main>
  `

  bindSectionTabs()
  bindDataConfirms(editing, stats)

  app.querySelectorAll('[data-devotion]').forEach((button) => {
    button.addEventListener('click', () => {
      location.hash = button.getAttribute('data-devotion')
    })
  })

  app.querySelectorAll('[data-remove-entry]').forEach((button) => {
    button.addEventListener('click', () => {
      const key = button.getAttribute('data-remove-entry')
      if (!key) return
      removeEntry(key)
      if (!getStats().recent.length) localStorage.setItem(DATA_EDIT_KEY, '0')
      renderData()
    })
  })
}

/**
 * @param {boolean} editing
 * @param {ReturnType<typeof getStats>} stats
 */
function bindDataConfirms(editing, stats) {
  const editButton = app.querySelector('#toggle-data-edit')
  const editConfirm = app.querySelector('#edit-confirm')
  const editYes = app.querySelector('#edit-confirm-yes')
  const editNo = app.querySelector('#edit-confirm-no')
  const clearButton = app.querySelector('#clear-journal')
  const clearConfirm = app.querySelector('#clear-confirm')
  const clearYes = app.querySelector('#clear-confirm-yes')
  const clearNo = app.querySelector('#clear-confirm-no')

  /**
   * @param {HTMLButtonElement | null} button
   * @param {HTMLElement | null} panel
   */
  const closePanel = (button, panel) => {
    if (panel instanceof HTMLElement) panel.hidden = true
    if (button instanceof HTMLButtonElement) button.setAttribute('aria-expanded', 'false')
  }

  /**
   * @param {HTMLButtonElement | null} button
   * @param {HTMLElement | null} panel
   * @param {HTMLButtonElement | null} focusTarget
   */
  const openPanel = (button, panel, focusTarget) => {
    closePanel(editButton instanceof HTMLButtonElement ? editButton : null, editConfirm instanceof HTMLElement ? editConfirm : null)
    closePanel(clearButton instanceof HTMLButtonElement ? clearButton : null, clearConfirm instanceof HTMLElement ? clearConfirm : null)
    if (!(panel instanceof HTMLElement) || !(button instanceof HTMLButtonElement)) return
    panel.hidden = false
    button.setAttribute('aria-expanded', 'true')
    if (focusTarget instanceof HTMLButtonElement) focusTarget.focus()
  }

  if (
    editButton instanceof HTMLButtonElement &&
    editConfirm instanceof HTMLElement &&
    editYes instanceof HTMLButtonElement &&
    editNo instanceof HTMLButtonElement
  ) {
    editButton.addEventListener('click', () => {
      if (editButton.disabled) return
      if (editConfirm.hidden) openPanel(editButton, editConfirm, editYes)
      else closePanel(editButton, editConfirm)
    })

    editNo.addEventListener('click', () => {
      closePanel(editButton, editConfirm)
      editButton.focus()
    })

    editYes.addEventListener('click', () => {
      localStorage.setItem(DATA_EDIT_KEY, editing ? '0' : '1')
      renderData()
    })
  }

  if (
    clearButton instanceof HTMLButtonElement &&
    clearConfirm instanceof HTMLElement &&
    clearYes instanceof HTMLButtonElement &&
    clearNo instanceof HTMLButtonElement
  ) {
    clearButton.addEventListener('click', () => {
      if (!stats.total || clearButton.disabled) return
      if (clearConfirm.hidden) openPanel(clearButton, clearConfirm, clearYes)
      else closePanel(clearButton, clearConfirm)
    })

    clearNo.addEventListener('click', () => {
      closePanel(clearButton, clearConfirm)
      clearButton.focus()
    })

    clearYes.addEventListener('click', () => {
      clearJournal()
      localStorage.setItem(DATA_EDIT_KEY, '0')
      renderData()
    })
  }
}

function sacramentEditMode() {
  return localStorage.getItem(SACRAMENT_EDIT_KEY) === '1'
}

function renderMassConfession() {
  leaveRosary()
  localStorage.setItem(SECTION_KEY, 'mass-confession')
  const stats = getSacramentStats()
  const editing = sacramentEditMode()
  const whenValue = toDatetimeLocalValue()

  const historyRows = stats.entries.length
    ? stats.entries
        .map((entry) => {
          const title = SACRAMENT_KINDS[entry.kind].title
          const remove = editing
            ? `<button type="button" class="entry-remove" data-remove-sacrament="${escapeHtml(entry.key)}" aria-label="Remove ${escapeHtml(title)} on ${escapeHtml(formatWhen(entry.at))}">Remove</button>`
            : ''
          return `
            <li class="${editing ? 'data-entry--editing' : ''}">
              <span>${escapeHtml(title)}</span>
              <div class="data-entry-meta">
                <time datetime="${escapeHtml(entry.at)}">${escapeHtml(formatWhen(entry.at))}</time>
                ${remove}
              </div>
            </li>
          `
        })
        .join('')
    : `<li class="empty">No Masses or Confessions logged yet.</li>`

  const lastMass = stats.lastMass ? formatWhen(stats.lastMass.at) : 'None yet'
  const lastConfession = stats.lastConfession ? formatWhen(stats.lastConfession.at) : 'None yet'

  app.innerHTML = `
    <main class="app">
      <header class="brand">
        ${celticCrossMark()}
        <p class="brand-eyebrow">Celtic Abbey · Anno Domini M</p>
        <h1 class="brand-title">Mass / Confession</h1>
      </header>
      ${tabNav('mass-confession')}
      <p class="data-lead">A quiet ledger of the Masses you attend and the Confessions you make. Times are saved on this device.</p>
      <div class="log-when">
        <label for="sacrament-when">When</label>
        <input id="sacrament-when" type="datetime-local" value="${escapeHtml(whenValue)}" />
        <p class="log-error" id="sacrament-when-error" hidden>Choose a valid time that is not in the future.</p>
      </div>
      ${sacramentLogControl('mass')}
      ${sacramentLogControl('confession')}
      <section class="stats-grid" aria-label="Summary">
        <div class="stat">
          <p class="stat-value">${stats.massMonth}</p>
          <p class="stat-label">Masses this month</p>
        </div>
        <div class="stat">
          <p class="stat-value">${stats.confessionYear}</p>
          <p class="stat-label">Confessions this year</p>
        </div>
        <div class="stat stat--wide">
          <p class="stat-value stat-value--when">${escapeHtml(lastMass)}</p>
          <p class="stat-label">Last Mass</p>
        </div>
        <div class="stat stat--wide">
          <p class="stat-value stat-value--when">${escapeHtml(lastConfession)}</p>
          <p class="stat-label">Last Confession</p>
        </div>
      </section>
      <section class="data-block">
        <div class="data-block-head">
          <h2>History</h2>
          <div class="data-confirm">
            <button type="button" class="edit-toggle" id="toggle-sacrament-edit"${stats.entries.length ? '' : ' disabled'} aria-pressed="${editing}" aria-expanded="false" aria-controls="sacrament-edit-confirm">
              ${editing ? 'Done' : 'Edit'}
            </button>
            <div class="prayed-confirm data-confirm-panel" id="sacrament-edit-confirm" hidden>
              <p class="prayed-confirm-prompt">${
                editing
                  ? 'Finish editing Mass and Confession entries?'
                  : 'Show remove controls for Mass and Confession entries?'
              }</p>
              <div class="prayed-confirm-actions">
                <button type="button" class="prayed-confirm-yes" id="sacrament-edit-yes">Confirm</button>
                <button type="button" class="prayed-confirm-no" id="sacrament-edit-no">Cancel</button>
              </div>
            </div>
          </div>
        </div>
        <ul class="data-list data-list--recent">${historyRows}</ul>
      </section>
      <div class="data-actions">
        <div class="data-confirm data-confirm--block">
          <button type="button" class="danger" id="clear-sacraments"${stats.total ? '' : ' disabled'} aria-expanded="false" aria-controls="sacrament-clear-confirm">Clear Mass and Confession history</button>
          <div class="prayed-confirm data-confirm-panel" id="sacrament-clear-confirm" hidden>
            <p class="prayed-confirm-prompt">Clear all Mass and Confession timestamps from this device?</p>
            <div class="prayed-confirm-actions">
              <button type="button" class="prayed-confirm-yes" id="sacrament-clear-yes">Confirm</button>
              <button type="button" class="prayed-confirm-no" id="sacrament-clear-no">Cancel</button>
            </div>
          </div>
        </div>
      </div>
    </main>
  `

  bindSectionTabs()
  bindMassConfessionControls(editing, stats)

  app.querySelectorAll('[data-remove-sacrament]').forEach((button) => {
    button.addEventListener('click', () => {
      const key = button.getAttribute('data-remove-sacrament')
      if (!key) return
      removeSacramentEntry(key)
      if (!getSacramentStats().entries.length) localStorage.setItem(SACRAMENT_EDIT_KEY, '0')
      renderMassConfession()
    })
  })
}

/**
 * @param {'mass' | 'confession'} kind
 */
function sacramentLogControl(kind) {
  const meta = SACRAMENT_KINDS[kind]
  return `
    <div class="prayed">
      <button type="button" class="prayed-btn" id="log-${kind}" aria-expanded="false" aria-controls="log-${kind}-confirm">
        <span class="prayed-label">${escapeHtml(meta.logLabel)}</span>
      </button>
      <div class="prayed-confirm" id="log-${kind}-confirm" hidden>
        <p class="prayed-confirm-prompt">${escapeHtml(meta.confirmPrompt)}</p>
        <div class="prayed-confirm-actions">
          <button type="button" class="prayed-confirm-yes" id="log-${kind}-yes">Confirm</button>
          <button type="button" class="prayed-confirm-no" id="log-${kind}-no">Cancel</button>
        </div>
      </div>
    </div>
  `
}

/**
 * @param {boolean} editing
 * @param {ReturnType<typeof getSacramentStats>} stats
 */
function bindMassConfessionControls(editing, stats) {
  const whenInput = app.querySelector('#sacrament-when')
  const whenError = app.querySelector('#sacrament-when-error')
  const massButton = app.querySelector('#log-mass')
  const massConfirm = app.querySelector('#log-mass-confirm')
  const massYes = app.querySelector('#log-mass-yes')
  const massNo = app.querySelector('#log-mass-no')
  const confessionButton = app.querySelector('#log-confession')
  const confessionConfirm = app.querySelector('#log-confession-confirm')
  const confessionYes = app.querySelector('#log-confession-yes')
  const confessionNo = app.querySelector('#log-confession-no')
  const editButton = app.querySelector('#toggle-sacrament-edit')
  const editConfirm = app.querySelector('#sacrament-edit-confirm')
  const editYes = app.querySelector('#sacrament-edit-yes')
  const editNo = app.querySelector('#sacrament-edit-no')
  const clearButton = app.querySelector('#clear-sacraments')
  const clearConfirm = app.querySelector('#sacrament-clear-confirm')
  const clearYes = app.querySelector('#sacrament-clear-yes')
  const clearNo = app.querySelector('#sacrament-clear-no')

  /**
   * @param {HTMLButtonElement | null} button
   * @param {HTMLElement | null} panel
   */
  const closePanel = (button, panel) => {
    if (panel instanceof HTMLElement) panel.hidden = true
    if (button instanceof HTMLButtonElement) button.setAttribute('aria-expanded', 'false')
  }

  const closeAllPanels = () => {
    closePanel(massButton instanceof HTMLButtonElement ? massButton : null, massConfirm instanceof HTMLElement ? massConfirm : null)
    closePanel(
      confessionButton instanceof HTMLButtonElement ? confessionButton : null,
      confessionConfirm instanceof HTMLElement ? confessionConfirm : null
    )
    closePanel(editButton instanceof HTMLButtonElement ? editButton : null, editConfirm instanceof HTMLElement ? editConfirm : null)
    closePanel(clearButton instanceof HTMLButtonElement ? clearButton : null, clearConfirm instanceof HTMLElement ? clearConfirm : null)
  }

  /**
   * @param {HTMLButtonElement | null} button
   * @param {HTMLElement | null} panel
   * @param {HTMLButtonElement | null} focusTarget
   */
  const openPanel = (button, panel, focusTarget) => {
    closeAllPanels()
    if (!(panel instanceof HTMLElement) || !(button instanceof HTMLButtonElement)) return
    panel.hidden = false
    button.setAttribute('aria-expanded', 'true')
    if (focusTarget instanceof HTMLButtonElement) focusTarget.focus()
  }

  const hideWhenError = () => {
    if (whenError instanceof HTMLElement) whenError.hidden = true
  }

  /**
   * @returns {Date | null}
   */
  const chosenWhen = () => {
    if (!(whenInput instanceof HTMLInputElement) || !whenInput.value) return new Date()
    const parsed = parseDatetimeLocal(whenInput.value)
    if (!parsed || parsed.getTime() > Date.now() + 60 * 1000) return null
    return parsed
  }

  if (whenInput instanceof HTMLInputElement) {
    whenInput.addEventListener('input', hideWhenError)
  }

  /**
   * @param {'mass' | 'confession'} kind
   * @param {Element | null} button
   * @param {Element | null} confirm
   * @param {Element | null} yes
   * @param {Element | null} no
   */
  const bindLog = (kind, button, confirm, yes, no) => {
    if (
      !(button instanceof HTMLButtonElement) ||
      !(confirm instanceof HTMLElement) ||
      !(yes instanceof HTMLButtonElement) ||
      !(no instanceof HTMLButtonElement)
    ) {
      return
    }

    button.addEventListener('click', () => {
      hideWhenError()
      if (confirm.hidden) openPanel(button, confirm, yes)
      else closePanel(button, confirm)
    })

    no.addEventListener('click', () => {
      closePanel(button, confirm)
      button.focus()
    })

    yes.addEventListener('click', () => {
      const when = chosenWhen()
      if (!when) {
        if (whenError instanceof HTMLElement) whenError.hidden = false
        closePanel(button, confirm)
        if (whenInput instanceof HTMLInputElement) whenInput.focus()
        return
      }
      if (!isSacramentKind(kind)) return
      logSacrament(kind, when)
      renderMassConfession()
    })
  }

  bindLog('mass', massButton, massConfirm, massYes, massNo)
  bindLog('confession', confessionButton, confessionConfirm, confessionYes, confessionNo)

  if (
    editButton instanceof HTMLButtonElement &&
    editConfirm instanceof HTMLElement &&
    editYes instanceof HTMLButtonElement &&
    editNo instanceof HTMLButtonElement
  ) {
    editButton.addEventListener('click', () => {
      if (editButton.disabled) return
      if (editConfirm.hidden) openPanel(editButton, editConfirm, editYes)
      else closePanel(editButton, editConfirm)
    })

    editNo.addEventListener('click', () => {
      closePanel(editButton, editConfirm)
      editButton.focus()
    })

    editYes.addEventListener('click', () => {
      localStorage.setItem(SACRAMENT_EDIT_KEY, editing ? '0' : '1')
      renderMassConfession()
    })
  }

  if (
    clearButton instanceof HTMLButtonElement &&
    clearConfirm instanceof HTMLElement &&
    clearYes instanceof HTMLButtonElement &&
    clearNo instanceof HTMLButtonElement
  ) {
    clearButton.addEventListener('click', () => {
      if (!stats.total || clearButton.disabled) return
      if (clearConfirm.hidden) openPanel(clearButton, clearConfirm, clearYes)
      else closePanel(clearButton, clearConfirm)
    })

    clearNo.addEventListener('click', () => {
      closePanel(clearButton, clearConfirm)
      clearButton.focus()
    })

    clearYes.addEventListener('click', () => {
      clearSacramentLog()
      localStorage.setItem(SACRAMENT_EDIT_KEY, '0')
      renderMassConfession()
    })
  }
}

function verseBlock(leader, response) {
  return `
    <div>
      <p><span class="verse-label">V.</span> ${escapeHtml(leader)}</p>
      <p><span class="verse-label">R.</span> ${escapeHtml(response)}</p>
    </div>
  `
}

function prayerBlock(title, text, omitTitle) {
  const heading = omitTitle || !title ? '' : `<h2>${escapeHtml(title)}</h2>`
  return `
    <div>
      ${heading}
      <p>${formatText(text)}</p>
    </div>
  `
}

function renderStep(step, lang, pageTitle) {
  if (step.type === 'section') {
    const english = `<div><h2>${escapeHtml(step.title)}</h2></div>`
    const latin = `<div><h2>${escapeHtml(step.latinTitle)}</h2></div>`
    const body = lang === 'la' ? latin : lang === 'both' ? english + latin : english
    return `<section class="step section ${lang === 'both' ? 'bilingual' : ''}">${body}</section>`
  }

  if (step.type === 'note') {
    const english = `<div><p class="note">${escapeHtml(step.text)}</p></div>`
    const latin = `<div><p class="note">${escapeHtml(step.latinText)}</p></div>`
    const body = lang === 'la' ? latin : lang === 'both' ? english + latin : english
    return `<section class="step ${lang === 'both' ? 'bilingual' : ''}">${body}</section>`
  }

  if (step.type === 'dialogue') {
    const english = verseBlock(step.leader, step.response)
    const latin = verseBlock(step.latinLeader, step.latinResponse)
    const body =
      lang === 'la' ? latin : lang === 'both' ? english + latin : english
    return `<section class="step dialogue ${lang === 'both' ? 'bilingual' : ''}">${body}</section>`
  }

  const prayer = prayers[step.id]
  if (!prayer) return ''
  const sameAsPage = prayer.title === pageTitle
  const englishLines = prayer.text.split('\n')
  const latinLines = prayer.latinText.split('\n')
  if (lang === 'both' && englishLines.length > 1 && englishLines.length === latinLines.length) {
    const hideLatinTitle = prayer.latinTitle === pageTitle || sameAsPage
    const heading =
      sameAsPage && hideLatinTitle
        ? ''
        : `
          <div class="bilingual line">
            <div>${sameAsPage ? '' : `<h2>${escapeHtml(prayer.title)}</h2>`}</div>
            <div>${hideLatinTitle ? '' : `<h2>${escapeHtml(prayer.latinTitle)}</h2>`}</div>
          </div>
        `
    const rows = englishLines
      .map(
        (line, index) => `
          <div class="bilingual line">
            <div><p>${escapeHtml(line)}</p></div>
            <div><p>${escapeHtml(latinLines[index])}</p></div>
          </div>
        `
      )
      .join('')
    return `<section class="step lines">${heading}${rows}</section>`
  }
  const english = prayerBlock(prayer.title, prayer.text, sameAsPage)
  const hideLatinTitle = prayer.latinTitle === pageTitle || (lang === 'both' && sameAsPage)
  const latin = prayerBlock(prayer.latinTitle, prayer.latinText, hideLatinTitle)
  const body = lang === 'la' ? latin : lang === 'both' ? english + latin : english
  return `<section class="step ${lang === 'both' ? 'bilingual' : ''}">${body}</section>`
}

function languageControl(lang) {
  const option = (value, label) => `
    <button type="button" data-lang="${value}" aria-pressed="${lang === value}">
      ${label}
    </button>
  `
  return `
    <div class="lang" role="group" aria-label="Language">
      ${option('en', 'English')}
      ${option('la', 'Latin')}
      ${option('both', 'Both')}
    </div>
  `
}

function mysteryControl(devotion, lang = 'en') {
  if (!devotion.sets) return ''
  const buttons = devotion.sets
    .map(
      (set) => `
        <button type="button" data-set="${set.id}" aria-pressed="${set.id === devotion.activeSet.id}">
          ${escapeHtml(set.label)}
        </button>
      `
    )
    .join('')
  const english = devotion.activeSet.note
    ? devotion.activeSet.note
    : `${devotion.activeSet.title}. Traditionally prayed on ${devotion.activeSet.days}.`
  const latin = devotion.activeSet.latinNote || ''
  const detail =
    lang === 'la' && latin
      ? `<p class="days">${escapeHtml(latin)}</p>`
      : lang === 'both' && latin
        ? `<div class="bilingual days-pair"><div><p class="days">${escapeHtml(english)}</p></div><div><p class="days">${escapeHtml(latin)}</p></div></div>`
        : `<p class="days">${escapeHtml(english)}</p>`
  return `
    <div class="lang" role="group" aria-label="${escapeHtml(devotion.setsLabel || 'Mysteries')}">${buttons}</div>
    ${detail}
  `
}

function renderDevotion(devotion) {
  leaveRosary()
  const lang = currentLang()
  const sectionId = devotion.category || categoryForDevotion(devotion.id)
  localStorage.setItem(SECTION_KEY, sectionId)
  const backLabel = sectionLabel(sectionId)
  const rosary = devotion.id.startsWith('rosary-')
  const chaplet = devotion.id === 'divine-mercy'
  const michaelChaplet = devotion.id === 'saint-michael-chaplet'
  const interactive = rosary || chaplet || michaelChaplet
  const columns =
    lang === 'both'
      ? `<div class="column-labels" aria-hidden="true"><span>English</span><span>Latin</span></div>`
      : ''
  const body = interactive
    ? '<div id="rosary-root"></div>'
    : `${columns}${devotion.steps.map((step) => renderStep(step, lang, devotion.title)).join('')}`
  app.innerHTML = `
    <main class="app${lang === 'both' ? ' app--both' : ''}">
      <button type="button" class="back" id="back">${escapeHtml(backLabel)}</button>
      ${tabNav(sectionId)}
      <h1>${escapeHtml(devotion.title)}</h1>
      ${summaryMarkup(devotion, lang)}
      ${mysteryControl(devotion, lang)}
      ${languageControl(lang)}
      ${prayedControl()}
      ${body}
    </main>
  `

  document.querySelector('#back').addEventListener('click', () => {
    location.hash = sectionId
  })

  bindSectionTabs()
  bindPrayedControl(devotion)

  app.querySelectorAll('[data-lang]').forEach((button) => {
    button.addEventListener('click', () => {
      localStorage.setItem(LANG_KEY, button.getAttribute('data-lang'))
      renderDevotion(devotion)
    })
  })

  app.querySelectorAll('[data-set]').forEach((button) => {
    button.addEventListener('click', () => {
      location.hash = `${devotion.setBase}-${button.getAttribute('data-set')}`
    })
  })

  if (interactive) {
    const rosaryRoot = app.querySelector('#rosary-root')
    if (rosaryRoot instanceof HTMLElement) {
      if (chaplet) mountChaplet(rosaryRoot, lang)
      else if (michaelChaplet) mountMichaelChaplet(rosaryRoot, lang)
      else if (devotion.activeSet) mountRosary(rosaryRoot, devotion, lang)
    }
  }
}

function render() {
  const id = location.hash.replace(/^#/, '')
  if (!id || isSection(id)) {
    renderHome(id && isSection(id) ? id : currentSection())
    return
  }
  const devotion = getDevotion(id)
  if (devotion) {
    renderDevotion(devotion)
    return
  }
  renderHome()
}

function msUntilNextLocalDay() {
  const now = new Date()
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  return Math.max(50, next.getTime() - now.getTime() + 50)
}

/** @type {ReturnType<typeof setTimeout> | undefined} */
let dayResetTimer

function scheduleDayReset() {
  clearTimeout(dayResetTimer)
  dayResetTimer = setTimeout(() => {
    refreshIfDayChanged()
    scheduleDayReset()
  }, msUntilNextLocalDay())
}

function localDayStamp(date = new Date()) {
  return `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
}

let shownDay = localDayStamp()

function refreshIfDayChanged() {
  const today = localDayStamp()
  if (today === shownDay) return
  shownDay = today
  render()
}

window.addEventListener('hashchange', () => {
  window.scrollTo(0, 0)
  render()
  shownDay = localDayStamp()
})
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return
  refreshIfDayChanged()
  scheduleDayReset()
})
scheduleDayReset()
render()
shownDay = localDayStamp()
app?.setAttribute('data-ready', '1')
document.getElementById('boot-status')?.remove()
try {
  sessionStorage.removeItem('reg-prayers-boot-recover')
} catch {
  // Private mode can block sessionStorage; the app can still open.
}
