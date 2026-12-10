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
  formatClock,
  formatWhen,
  getStats,
  latestEntry,
  markPrayed,
  prayedToday,
  removeEntry
} from './journal.js'
import { leaveRosary, mountChaplet, mountRosary } from './rosary.js'

const DATA_EDIT_KEY = 'reg-prayers-data-edit'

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
  if (saved === 'data') return 'data'
  return isDevotionCategory(saved || '')
    ? /** @type {import('./data/prayers.js').DevotionCategory} */ (saved)
    : 'prayers'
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

function closePrayedDialog() {
  document.getElementById('prayed-dialog')?.remove()
}

function renderHome(sectionId = currentSection()) {
  leaveRosary()
  closePrayedDialog()
  if (sectionId === 'data') {
    renderData()
    return
  }

  localStorage.setItem(SECTION_KEY, sectionId)
  const title = sectionLabel(sectionId)

  const items = listDevotions(sectionId)
    .map((devotion) => {
      const doneToday = listPrayedToday(devotion.id)
      const last = latestForList(devotion.id)
      const meta = last
        ? `<span class="prayer-meta">${doneToday ? 'Prayed today · ' : 'Last · '}${escapeHtml(formatWhen(last.at))}</span>`
        : ''
      return `
        <li>
          <button type="button" data-devotion="${devotion.id}" class="${doneToday ? 'prayed-today' : ''}">
            <span class="prayer-title-row">
              <span>${escapeHtml(devotion.title)}</span>
              ${doneToday ? '<span class="prayed-mark" aria-hidden="true">✓</span>' : ''}
            </span>
            ${meta}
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

/**
 * @param {string} devotionId
 */
function listPrayedToday(devotionId) {
  if (devotionId === 'rosary') {
    return ['joyful', 'sorrowful', 'glorious', 'luminous'].some((setId) => prayedToday(`rosary-${setId}`))
  }
  if (devotionId === 'purgatory') {
    return ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].some((dayId) =>
      prayedToday(`purgatory-${dayId}`)
    )
  }
  return prayedToday(devotionId)
}

/**
 * @param {string} devotionId
 */
function latestForList(devotionId) {
  if (devotionId === 'rosary') {
    return ['joyful', 'sorrowful', 'glorious', 'luminous']
      .map((setId) => latestEntry(`rosary-${setId}`))
      .filter(Boolean)
      .sort((a, b) => b.at.localeCompare(a.at))[0]
  }
  if (devotionId === 'purgatory') {
    return ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
      .map((dayId) => latestEntry(`purgatory-${dayId}`))
      .filter(Boolean)
      .sort((a, b) => b.at.localeCompare(a.at))[0]
  }
  return latestEntry(devotionId)
}

function prayedStampText(devotionId) {
  const last = latestEntry(devotionId)
  if (!last) return 'Ready to mark the next time you pray'
  if (prayedToday(devotionId)) return `Last marked today at ${formatClock(last.at)}`
  return `Last prayed ${formatWhen(last.at)}`
}

function prayedControl(devotion) {
  const meta = journalMeta(devotion)
  return `
    <div class="prayed">
      <button type="button" class="prayed-btn" id="prayed-btn" aria-haspopup="dialog">
        <span class="prayed-copy">
          <span class="prayed-label">I prayed this</span>
          <span class="prayed-stamp" id="prayed-stamp">${escapeHtml(prayedStampText(meta.id))}</span>
        </span>
      </button>
    </div>
  `
}

/**
 * @param {{ id: string, title: string, category?: string, activeSet?: { title?: string, label?: string } }} devotion
 */
function refreshPrayedStamp(devotion) {
  const stamp = app.querySelector('#prayed-stamp')
  if (!(stamp instanceof HTMLElement)) return
  stamp.textContent = prayedStampText(journalMeta(devotion).id)
}

/**
 * @param {{ id: string, title: string, category?: string, activeSet?: { title?: string, label?: string } }} devotion
 */
function bindPrayedControl(devotion) {
  const button = app.querySelector('#prayed-btn')
  if (!(button instanceof HTMLButtonElement)) return

  button.addEventListener('click', () => {
    openPrayedConfirm(devotion, button)
  })
}

/**
 * @param {{ id: string, title: string, category?: string, activeSet?: { title?: string, label?: string } }} devotion
 * @param {HTMLButtonElement} trigger
 */
function openPrayedConfirm(devotion, trigger) {
  const existing = document.getElementById('prayed-dialog')
  if (existing) existing.remove()

  const meta = journalMeta(devotion)
  const dialog = document.createElement('div')
  dialog.id = 'prayed-dialog'
  dialog.className = 'prayed-dialog'
  dialog.setAttribute('role', 'dialog')
  dialog.setAttribute('aria-modal', 'true')
  dialog.setAttribute('aria-labelledby', 'prayed-dialog-title')
  dialog.innerHTML = `
    <div class="prayed-dialog-backdrop" data-prayed-dismiss></div>
    <div class="prayed-dialog-panel">
      <p class="prayed-dialog-kicker">Confirm</p>
      <h2 id="prayed-dialog-title">Mark this prayer as prayed now?</h2>
      <p class="prayed-dialog-copy">${escapeHtml(meta.title)}</p>
      <div class="prayed-dialog-actions">
        <button type="button" class="prayed-dialog-yes" id="prayed-dialog-yes">Yes</button>
        <button type="button" class="prayed-dialog-no" id="prayed-dialog-no">No</button>
      </div>
    </div>
  `
  document.body.appendChild(dialog)

  const yes = dialog.querySelector('#prayed-dialog-yes')
  const no = dialog.querySelector('#prayed-dialog-no')
  const previouslyFocused = document.activeElement

  const close = () => {
    dialog.remove()
    document.removeEventListener('keydown', onKeyDown)
    if (previouslyFocused instanceof HTMLElement) previouslyFocused.focus()
    else trigger.focus()
  }

  /**
   * @param {KeyboardEvent} event
   */
  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      close()
    }
  }

  document.addEventListener('keydown', onKeyDown)

  dialog.querySelectorAll('[data-prayed-dismiss]').forEach((el) => {
    el.addEventListener('click', close)
  })

  no?.addEventListener('click', close)

  yes?.addEventListener('click', () => {
    markPrayed(meta)
    refreshPrayedStamp(devotion)
    close()
    trigger.focus()
  })

  if (yes instanceof HTMLButtonElement) yes.focus()
}

function dataEditMode() {
  return localStorage.getItem(DATA_EDIT_KEY) === '1'
}

function renderData() {
  leaveRosary()
  closePrayedDialog()
  localStorage.setItem(SECTION_KEY, 'data')
  const stats = getStats()
  const editing = dataEditMode()
  const categoryRows = sections
    .filter((section) => section.id !== 'data')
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
    : `<li class="empty">Mark a prayer as prayed to begin your record.</li>`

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
          <button type="button" class="edit-toggle" id="toggle-data-edit"${stats.recent.length ? '' : ' disabled'} aria-pressed="${editing}">
            ${editing ? 'Done' : 'Edit'}
          </button>
        </div>
        <ul class="data-list data-list--recent">${recentRows}</ul>
      </section>
      <div class="data-actions">
        <button type="button" class="danger" id="clear-journal"${stats.total ? '' : ' disabled'}>Clear prayer history</button>
      </div>
    </main>
  `

  bindSectionTabs()

  app.querySelectorAll('[data-devotion]').forEach((button) => {
    button.addEventListener('click', () => {
      location.hash = button.getAttribute('data-devotion')
    })
  })

  app.querySelector('#toggle-data-edit')?.addEventListener('click', () => {
    localStorage.setItem(DATA_EDIT_KEY, editing ? '0' : '1')
    renderData()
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

  app.querySelector('#clear-journal')?.addEventListener('click', () => {
    if (!stats.total) return
    const confirmed = window.confirm('Clear all prayer timestamps from this device?')
    if (!confirmed) return
    clearJournal()
    localStorage.setItem(DATA_EDIT_KEY, '0')
    renderData()
  })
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

function mysteryControl(devotion) {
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
  const detail = devotion.activeSet.note
    ? devotion.activeSet.note
    : `${devotion.activeSet.title}. Traditionally prayed on ${devotion.activeSet.days}.`
  return `
    <div class="lang" role="group" aria-label="${escapeHtml(devotion.setsLabel || 'Mysteries')}">${buttons}</div>
    <p class="days">${escapeHtml(detail)}</p>
  `
}

function renderDevotion(devotion) {
  leaveRosary()
  closePrayedDialog()
  const lang = currentLang()
  const sectionId = devotion.category || categoryForDevotion(devotion.id)
  localStorage.setItem(SECTION_KEY, sectionId)
  const backLabel = sectionLabel(sectionId)
  const rosary = devotion.id.startsWith('rosary-')
  const chaplet = devotion.id === 'divine-mercy'
  const interactive = rosary || chaplet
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
      ${mysteryControl(devotion)}
      ${languageControl(lang)}
      ${prayedControl(devotion)}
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

window.addEventListener('hashchange', render)
render()
