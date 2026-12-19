/*
 * SPDX-License-Identifier: GPL-2.0-or-later
 * Copyright (C) 2026 iGReD
 */

// DOM rendering and UI event handlers.

import { SessionManager } from './session.js'

/** String used to mask the UUID in the table. */
const MASK = '\u2022'.repeat(16)
/** Constant for the number of milliseconds to reveal the UUID before masking it again. */
const REVEAL_MS = 10000

// Looked up on use so importing this module has no DOM side effects.
const $ = (id) => document.getElementById(id)

/**
 * Sets the status message and applies the appropriate styling for success or error.
 * @param {string} message The status message to display. If empty, clears the status.
 * @param {boolean=} isError True if the message is an error, false for success.
 */
function setStatus (message, isError = false) {
  const el = $('status')
  el.textContent = message || ''
  el.className = 'status ' + (isError ? 'error' : 'ok')
}

/** Displays an error message in the status area, optionally with a custom message prefix.
 * @param {Error} error The error object containing the message to display.
 * @param message An optional custom message prefix to display before the error message.
 */
function setErrorStatus (error, message = '') {
  if (!message) {
    setStatus(error.message, true)
  } else {
    setStatus(`${message}: ${error.message}`, true)
  }
}

/**
 * Creates an HTML element with the given tag, properties, and children.
 * @param {string} tag The tag name of the element to create.
 * @param props An object containing properties to set on the element (default is an empty object).
 * @param {(Node | string)[]} children An array of child nodes or strings to append to the element (default is an empty array).
 * @returns {HTMLElement} See above.
 */
function el (tag, props = {}, children = []) {
  const node = Object.assign(document.createElement(tag), props)
  children.forEach((c) => node.append(c))
  return node
}

/**
 * Creates a div element with the class 'field' containing the given children.
 * @param {(Node | string)[]} children An array of child nodes or strings to append to the div.
 * @returns {HTMLElement} See above.
 */
function fieldLine (children) {
  return el('div', { className: 'field' }, children)
}

/**
 * Creates a div element with the class 'actions' containing the given children.
 * @param {(Node | string)[]} children An array of child nodes or strings to append to the div.
 * @returns {HTMLElement} See above.
 */
function actionLine (children) {
  return el('div', { className: 'actions' }, children)
}

class SessionRenderer {
  /** @type {Session} */ session

  /**
   * Creates a new SessionRenderer instance for the given session.
   * @param {Session} session The Session instance to render.
   */
  constructor (session) {
    this.session = session
  }

  /**
   * Renders the session as a table row with cells for each property and action buttons.
   * @returns {HTMLTableRowElement} See above.
   */
  renderRow () {
    return el('tr', {}, [
      this.#selectCell(),
      this.#userCell(),
      this.#groupCell(),
      this.#userAgentCell(),
      this.#descriptionCell(),
      this.#startedCell(),
      this.#endsAtCell(),
      this.#timeoutCell('timeToLive', 'timeToLiveMinutes'),
      this.#timeoutCell('timeToIdle', 'timeToIdleMinutes'),
      this.#uuidCell(),
    ])
  }

  /**
   * Renders the user cell with the session owner's display name.
   * @returns {HTMLTableCellElement} See above.
   */
  #userCell () {
    return el('td', { textContent: this.session.user || 'unknown' })
  }

  /**
   * Renders the UUID cell with a masked value and buttons to show or copy the UUID.
   * @returns {HTMLTableCellElement} See above.
   */
  #uuidCell () {
    const text = el('span', { className: 'uuid', textContent: MASK })
    const showBtn = el('button', { type: 'button', textContent: 'Show' })
    const copyBtn = el('button', { type: 'button', textContent: 'Copy' })
    let timer = null

    /** Hides the UUID by masking it and resetting the show button text. */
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
      }).catch(setErrorStatus)
    })

    copyBtn.addEventListener('click', () => {
      this.session.fetchUuid()
        .then((uuid) => navigator.clipboard.writeText(uuid))
        .then(() => setStatus('UUID copied to clipboard', false))
        .catch(setErrorStatus)
    })

    return el('td', {}, [fieldLine([text]), actionLine([showBtn, copyBtn])])
  }

  /**
   * Renders the description cell with a label and an edit button that allows editing the description.
   * @returns {HTMLTableCellElement} See above.
   */
  #descriptionCell () {
    const td = el('td')
    const label = el('span', { textContent: this.session.description || '' })
    const editBtn = el('button', { type: 'button', textContent: this.session.description ? 'Edit' : 'Add description' })

    editBtn.addEventListener('click', () => {
      /** @type {HTMLInputElement} */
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
        }).catch(setErrorStatus)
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

  /**
   * Renders the select cell with a checkbox for selecting the session, and a badge if it's the current session.
   * @returns {HTMLTableCellElement} See above.
   */
  #selectCell () {
    const checkbox = el('input', { type: 'checkbox', disabled: this.session.current })
    checkbox.dataset.id = this.session.id.toString()
    checkbox.title = this.session.current ? 'The current session cannot be removed' : ''
    const selectCell = el('td', {}, [checkbox])
    if (this.session.current) {
      selectCell.prepend(el('span', { className: 'badge', textContent: 'current' }))
    }
    return selectCell
  }

  /**
   * Renders the group cell with the session's group name or 'unknown' if not available, and a tooltip if unknown.
   * @returns {HTMLTableCellElement} See above.
   */
  #groupCell () {
    return el('td', {
      textContent: this.session.group || 'unknown',
      title: this.session.group ? '' : 'The group could not be determined for this session'
    })
  }

  /**
   * Renders the user agent cell with the session's user agent string or 'n/a' if not available.
   * @returns {HTMLTableCellElement} See above.
   */
  #userAgentCell () {
    return el('td', { textContent: this.session.userAgent || 'n/a' })
  }

  /**
   * Renders the started cell with the session's start time formatted as a local date string, or 'n/a' if not available.
   * @returns {HTMLTableCellElement} See above.
   */
  #startedCell () {
    return el('td', { textContent: this.session.started ? new Date(this.session.started).toLocaleString() : 'n/a' })
  }

  /**
   * Renders the endsAt cell with the session's expiration time formatted as a local date string, or 'n/a' if not available.
   * @returns {HTMLTableCellElement} See above.
   */
  #endsAtCell () {
    return el('td', { textContent: this.session.endsAt ? new Date(this.session.endsAt).toLocaleString() : 'n/a' })
  }

  /**
   * Formats a duration in milliseconds into a human-readable string (e.g., "5 min", "1.5 h", "2 d"), or returns 'none' if the duration is zero or negative.
   * @param millis The duration in milliseconds to format.
   * @returns {string} See above.
   */
  static formatDuration (millis) {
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

  /**
   * Displays a confirmation dialog if the new time-to-live would cause the session to expire immediately, and returns a promise that resolves to true if the user confirms or false if they cancel.
   * @returns {Promise<boolean>} The promise resolves to true if the user confirms, false if they cancel.
   */
  #confirmImmediateExpiry () {
    const dialog = $('ttl-warning-dialog')
    const elapsed = SessionRenderer.formatDuration(Date.now() - this.session.started)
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

  /**
   * Renders the timeout cell with the current timeout value and an edit button that allows editing the timeout.
   * @param {string} field The session property name for the timeout (either 'timeToLive' or 'timeToIdle').
   * @param {string} payloadField The field name to update in the server payload (either 'timeToLiveMinutes' or 'timeToIdleMinutes').
   * @returns {HTMLTableCellElement} See above.
   */
  #timeoutCell (field, payloadField) {
    const td = el('td')
    const editBtn = el('button', { type: 'button', textContent: 'Edit' })

    editBtn.addEventListener('click', () => {
      /** @type {HTMLInputElement} */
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
          ? this.#confirmImmediateExpiry()
          : Promise.resolve(true)
        proceed.then((ok) => {
          if (!ok) {
            return loadSessions()
          }
          return this.session.saveTimeout(payloadField, input.value).then(() => {
            setStatus('Timeout updated', false)
            return loadSessions()
          })
        }).catch(setErrorStatus)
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

    td.append(fieldLine([SessionRenderer.formatDuration(this.session[field])]), actionLine([editBtn]))
    return td
  }
}

/**
 * Renders the given array of sessions into the table body, replacing any existing rows.
 * If there are no sessions, displays a message indicating that there are no open sessions.
 * @param {Session[]} sessions An array of Session instances to render in the table.
 */
function renderRows (sessions) {
  $('select-all').checked = false
  updateRemoveButton()
  const bodyEl = $('sessions-body')
  if (sessions.length === 0) {
    bodyEl.replaceChildren(el('tr', {}, [el('td', { colSpan: 10, textContent: 'No open sessions.' })]))
    return
  }
  bodyEl.replaceChildren(...sessions.map((session) => new SessionRenderer(session).renderRow()))
}

/**
 * Returns an array of session IDs that are currently selected in the table by checking which checkboxes are checked.
 * @returns {number[]} See above.
 */
function selectedIds () {
  return Array.from($('sessions-body').querySelectorAll('input[type=checkbox]:checked'))
    .map((cb) => parseInt(cb.dataset.id, 10))
}

/** Enables or disables the "Remove Selected" button based on whether any sessions are selected. */
export function updateRemoveButton () {
  $('remove-selected').disabled = selectedIds().length === 0
}

/**
 * Fetches the list of sessions from the server and renders them in the table.
 * If there is an error during the fetch, displays an error message in the status area.
 * @returns {Promise<void>} A promise that resolves when the sessions have been loaded and rendered, or rejects if there was an error.
 */
export function loadSessions () {
  return SessionManager.fetchSessions()
    .then(renderRows)
    .catch((err) => setErrorStatus(err, 'Load error'))
}

/**
 * Deletes the selected sessions on the server after confirming with the user, and reloads the session list.
 * If there are any errors during deletion, displays an error message in the status area.
 * @returns {Promise<void>|void} A promise that resolves when the sessions have been deleted and the list reloaded, or void if the user cancels the deletion.
 */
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
  }).catch(setErrorStatus)
}

/**
 * Fetches the list of groups from the server and populates the group selection in the "create" dialogue.
 * If there is an error during the fetch, displays an error message in the "create" dialogue.
 * @returns {Promise<void>} A promise that resolves when the groups have been loaded and the selection populated, or rejects if there was an error.
 */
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

/**
 * Opens the "create" dialogue, resets the form, clears any previous error messages, and loads the list of groups for selection.
 * If there is an error loading the groups, displays an error message in the "create" dialogue.
 */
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

/** Closes the "create" dialogue and resets the form and error message. */
export function closeCreateDialog () {
  $('create-form').reset()
  $('create-dialog').close()
}

/**
 * Handles the submission of the "create" form, prevents the default form submission behaviour,
 * disables the submit button, and sends a request to create a new session with the provided form data.
 * If the session is created successfully, closes the dialogue, displays a success message, and reloads
 * the session list.
 * If there is an error during creation, displays an error message in the "create" dialogue.
 * Finally, re-enables the submit button regardless of success or failure.
 * @param {Event} event The submit event triggered by the form submission.
 */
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

/**
 * Toggles the selection of all sessions in the table based on the state of the "select-all" checkbox.
 * Updates the "Remove Selected" button state accordingly.
 */
export function toggleSelectAll () {
  const selectAll = $('select-all')
  $('sessions-body').querySelectorAll('input[type=checkbox]:not(:disabled)')
    .forEach((cb) => { cb.checked = selectAll.checked })
  updateRemoveButton()
}
