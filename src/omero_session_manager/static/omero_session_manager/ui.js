/*
 * SPDX-License-Identifier: GPL-2.0-or-later
 * Copyright (C) 2026 iGReD
 */

// DOM rendering and UI event handlers.

import { SessionManager } from './session.js'

const MASK = '\u2022'.repeat(16)
const REVEAL_MS = 10000

// Looked up on use so importing this module has no DOM side effects.
const $ = (id) => document.getElementById(id)

function setStatus (message, isError) {
  const el = $('status')
  el.textContent = message || ''
  el.className = 'status ' + (isError ? 'error' : 'ok')
}

function el (tag, props, children) {
  const node = Object.assign(document.createElement(tag), props || {});
  (children || []).forEach((c) => node.append(c))
  return node
}

// A value line; buttons always go on their own line below it.
function fieldLine (children) {
  return el('div', { className: 'field' }, children)
}

function actionLine (children) {
  return el('div', { className: 'actions' }, children)
}

class SessionRenderer {
  /** @type {Session} */ session

  constructor (session) {
    this.session = session
  }

  uuidCell () {
    const text = el('span', { className: 'uuid', textContent: MASK })
    const showBtn = el('button', { type: 'button', textContent: 'Show' })
    const copyBtn = el('button', { type: 'button', textContent: 'Copy' })
    let timer = null

    function hide () {
      clearTimeout(timer)
      text.textContent = MASK
      showBtn.textContent = 'Show'
    }

    showBtn.addEventListener('click', () => {
      if (showBtn.textContent === 'Hide') {
        hide()
        return
      }
      this.session.fetchUuid().then((uuid) => {
        text.textContent = uuid
        showBtn.textContent = 'Hide'
        timer = setTimeout(hide, REVEAL_MS)
      }).catch((err) => setStatus(err.message, true))
    })

    copyBtn.addEventListener('click', () => {
      this.session.fetchUuid()
        .then((uuid) => navigator.clipboard.writeText(uuid))
        .then(() => setStatus('UUID copied to clipboard', false))
        .catch((err) => setStatus(err.message, true))
    })

    return el('td', {}, [fieldLine([text]), actionLine([showBtn, copyBtn])])
  }

  descriptionCell () {
    const td = el('td')
    const label = el('span', { textContent: this.session.description || '' })
    const editBtn = el('button', { type: 'button', textContent: this.session.description ? 'Edit' : 'Add description' })

    editBtn.addEventListener('click', () => {
      const input = el('input', {
        className: 'description-input',
        type: 'text',
        value: this.session.description || '',
        maxLength: 100,
        placeholder: 'Session description'
      })
      const save = el('button', { type: 'button', textContent: 'Save' })
      const cancel = el('button', { type: 'button', textContent: 'Cancel' })

      save.addEventListener('click', () => {
        this.session.saveDescription(input.value).then(() => {
          setStatus('Session description saved', false)
          return loadSessions()
        }).catch((err) => setStatus(err.message, true))
      })
      cancel.addEventListener('click', loadSessions)
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') { save.click() }
        if (e.key === 'Escape') { cancel.click() }
      })

      td.replaceChildren(fieldLine([input]), actionLine([save, cancel]))
      input.focus()
    })

    td.append(fieldLine([label]), actionLine([editBtn]))
    return td
  }

  selectCell () {
    const checkbox = el('input', { type: 'checkbox', disabled: this.session.current })
    checkbox.dataset.id = this.session.id
    checkbox.title = this.session.current ? 'The current session cannot be removed' : ''
    const selectCell = el('td', {}, [checkbox])
    if (this.session.current) {
      selectCell.prepend(el('span', { className: 'badge', textContent: 'current' }))
    }
    return selectCell
  }

  groupCell () {
    return el('td', {
      textContent: this.session.group || 'unknown',
      title: this.session.group ? '' : 'The group could not be determined for this session'
    })
  }

  userAgentCell () {
    return el('td', { textContent: this.session.userAgent || 'n/a' })
  }

  startedCell () {
    return el('td', { textContent: this.session.started ? new Date(this.session.started).toLocaleString() : 'n/a' })
  }

  endsAtCell () {
    return el('td', { textContent: this.session.endsAt ? new Date(this.session.endsAt).toLocaleString() : 'n/a' })
  }

  static #formatDuration (millis) {
    if (millis == null || millis <= 0) {
      return 'none'
    }
    const minutes = Math.round(millis / 60000)
    if (minutes < 60) {
      return `${minutes} min`
    }
    if (minutes < 1440) {
      return `${(minutes / 60).toFixed(minutes % 60 ? 1 : 0)} h`
    }
    return `${(minutes / 1440).toFixed(minutes % 1440 ? 1 : 0)} d`
  }

  confirmImmediateExpiry () {
    const dialog = $('ttl-warning-dialog')
    const elapsed = SessionRenderer.#formatDuration(Date.now() - this.session.started)
    $('ttl-warning-text').textContent =
      `This session started ${elapsed} ago. The new time to live is shorter than that, ` +
      'so the session will be closed immediately' +
      (this.session.current ? ' and you will be logged out of the current Session Manager.' : '.')
    return new Promise((resolve) => {
      const confirmBtn = $('ttl-warning-confirm')
      const cancelBtn = $('ttl-warning-cancel')
      const finish = (result) => {
        confirmBtn.onclick = cancelBtn.onclick = dialog.oncancel = null
        dialog.close()
        resolve(result)
      }
      confirmBtn.onclick = () => finish(true)
      cancelBtn.onclick = () => finish(false)
      dialog.oncancel = (e) => {
        e.preventDefault()
        finish(false)
      }
      dialog.showModal()
    })
  }

  timeoutCell (field, payloadField) {
    const td = el('td')
    const editBtn = el('button', { type: 'button', textContent: 'Edit' })

    editBtn.addEventListener('click', () => {
      const input = el('input', {
        className: 'timeout-input',
        type: 'number',
        min: 1,
        step: 'any',
        value: this.session[field] > 0 ? Math.max(1, Math.round(this.session[field] / 60000)) : '',
        title: 'minutes'
      })
      const save = el('button', { type: 'button', textContent: 'Save' })
      const cancel = el('button', { type: 'button', textContent: 'Cancel' })

      save.addEventListener('click', () => {
        const proceed = this.session.expiresImmediately(field, input.value)
          ? this.confirmImmediateExpiry()
          : Promise.resolve(true)
        proceed.then((ok) => {
          if (!ok) {
            return loadSessions()
          }
          return this.session.saveTimeout(payloadField, input.value).then(() => {
            setStatus('Timeout updated', false)
            return loadSessions()
          })
        }).catch((err) => setStatus(err.message, true))
      })
      cancel.addEventListener('click', loadSessions)
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          save.click()
        }
        if (e.key === 'Escape') {
          e.preventDefault()
          cancel.click()
        }
      })

      td.replaceChildren(fieldLine([input, ' min']), actionLine([save, cancel]))
      input.focus()
    })

    td.append(fieldLine([SessionRenderer.#formatDuration(this.session[field])]), actionLine([editBtn]))
    return td
  }
}

function renderRows (sessions) {
  $('select-all').checked = false
  updateRemoveButton()
  const bodyEl = $('sessions-body')
  if (!sessions.length) {
    bodyEl.replaceChildren(el('tr', {}, [el('td', { colSpan: 9, textContent: 'No open sessions.' })]))
    return
  }
  bodyEl.replaceChildren(...sessions.map((session) => {
    const sessionRenderer = new SessionRenderer(session)
    return el('tr', {}, [
      sessionRenderer.selectCell(),
      sessionRenderer.descriptionCell(),
      sessionRenderer.uuidCell(),
      sessionRenderer.groupCell(),
      sessionRenderer.userAgentCell(),
      sessionRenderer.startedCell(),
      sessionRenderer.endsAtCell(),
      sessionRenderer.timeoutCell('timeToLive', 'timeToLiveMinutes'),
      sessionRenderer.timeoutCell('timeToIdle', 'timeToIdleMinutes')
    ])
  }))
}

function selectedIds () {
  return Array.from($('sessions-body').querySelectorAll('input[type=checkbox]:checked'))
    .map((cb) => parseInt(cb.dataset.id, 10))
}

export function updateRemoveButton () {
  $('remove-selected').disabled = selectedIds().length === 0
}

export function loadSessions () {
  return SessionManager.fetchSessions()
    .then(renderRows)
    .catch((err) => setStatus(`Load error: ${err.message}`, true))
}

export function removeSelected () {
  const ids = selectedIds()
  if (!ids.length || !window.confirm(`Remove ${ids.length} selected session(s)?`)) {
    return
  }
  SessionManager.deleteMany(ids).then((data) => {
    if (data.errors && data.errors.length) {
      setStatus(data.errors.map((e) => e.error).join('; '), true)
    } else if (data.ok) {
      setStatus(`Removed ${data.closed.length} session(s)`, false)
    } else {
      setStatus(data.error || 'Removal failed', true)
    }
    return loadSessions()
  }).catch((err) => setStatus(err.message, true))
}

function loadGroups () {
  return SessionManager.fetchGroups().then((data) => {
    const createGroup = $('create-group')
    createGroup.innerHTML = ''
    data.groups.forEach((name) => {
      const opt = document.createElement('option')
      opt.value = name
      opt.textContent = name
      if (name === data.current) {
        opt.selected = true
      }
      createGroup.appendChild(opt)
    })
  })
}

export function openCreateDialog () {
  const createForm = $('create-form')
  const createError = $('create-error')
  createForm.reset()
  createError.textContent = ''
  $('create-dialog').showModal()
  $('create-description').focus()
  loadGroups().catch((err) => {
    createError.textContent = err.message
  })
}

export function closeCreateDialog () {
  $('create-form').reset()
  $('create-dialog').close()
}

export function submitCreate (event) {
  event.preventDefault()
  const submit = $('create-submit')
  const payload = {
    group: $('create-group').value,
    description: $('create-description').value,
    timeToLiveMinutes: $('create-ttl').value,
    timeToIdleMinutes: $('create-idle').value
  }
  submit.disabled = true
  SessionManager.create(payload).then(() => {
    closeCreateDialog()
    setStatus('Session created', false)
    return loadSessions()
  }).catch((err) => {
    $('create-error').textContent = err.message
  }).finally(() => {
    submit.disabled = false
  })
}

export function toggleSelectAll () {
  const selectAll = $('select-all')
  $('sessions-body').querySelectorAll('input[type=checkbox]:not(:disabled)')
    .forEach((cb) => { cb.checked = selectAll.checked })
  updateRemoveButton()
}
