/*
 * SPDX-License-Identifier: GPL-2.0-or-later
 * Copyright (C) 2026 iGReD
 */

'use strict'

const MASK = '\u2022'.repeat(16)
const REVEAL_MS = 10000

const removeBtn = document.getElementById('remove-selected')

// Looked up on use so importing this module has no DOM side effects.
const $ = (id) => document.getElementById(id)

function csrfToken () {
  const match = document.cookie.match(/(?:^|; )csrftoken=([^;]+)/)
  return match ? decodeURIComponent(match[1]) : ''
}

function setStatus (message, isError) {
  const el = document.getElementById('status')
  el.textContent = message || ''
  el.className = 'status ' + (isError ? 'error' : 'ok')
}

// An expired session makes OMERO redirect API calls to the login page (HTML, status 200).
// The redirect target is the login URL, so reuse it and ask it to return to this page.
function parseJson (rsp) {
  const type = rsp.headers.get('Content-Type') || ''
  if (type.includes('application/json')) {
    return rsp.json()
  }
  if (rsp.redirected || rsp.status === 401 || rsp.status === 403) {
    const login = rsp.redirected ? new URL(rsp.url) : new URL('/webclient/login/', window.location.origin)
    login.search = '?url=' + encodeURIComponent(window.location.pathname + window.location.search)
    window.location.assign(login.href)
    return new Promise(() => {}) // page is navigating away
  }
  throw new Error(`Unexpected response (HTTP ${rsp.status})`)
}

function post (url, payload) {
  return fetch(url, {
    method: 'POST',
    credentials: 'same-origin',
    headers: {
      'X-CSRFToken': csrfToken(),
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload || {})
  }).then(parseJson)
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

// UUIDs are fetched only on demand and never kept in the DOM beyond the reveal timeout.
function fetchUuid (id) {
  return post(`api/sessions/${id}/uuid/`).then((data) => checkOk(data, 'Could not get UUID').uuid)
}

function checkOk (data, fallback) {
  if (!data.ok) {
    throw new Error(data.error || fallback)
  }
  return data
}

function uuidCell (row) {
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
    fetchUuid(row.id).then((uuid) => {
      text.textContent = uuid
      showBtn.textContent = 'Hide'
      timer = setTimeout(hide, REVEAL_MS)
    }).catch((err) => setStatus(err.message, true))
  })

  copyBtn.addEventListener('click', () => {
    fetchUuid(row.id)
      .then((uuid) => navigator.clipboard.writeText(uuid))
      .then(() => setStatus('UUID copied to clipboard', false))
      .catch((err) => setStatus(err.message, true))
  })

  return el('td', {}, [fieldLine([text]), actionLine([showBtn, copyBtn])])
}

function descriptionCell (row) {
  const td = el('td')
  const label = el('span', { textContent: row.description || '' })
  const editBtn = el('button', { type: 'button', textContent: row.description ? 'Edit' : 'Add description' })

  editBtn.addEventListener('click', () => {
    const input = el('input', {
      className: 'description-input',
      type: 'text',
      value: row.description || '',
      maxLength: 100,
      placeholder: 'Session description'
    })
    const save = el('button', { type: 'button', textContent: 'Save' })
    const cancel = el('button', { type: 'button', textContent: 'Cancel' })

    save.addEventListener('click', () => {
      function saveDescription (id, description) {
        return post(`api/sessions/${id}/description/`, { description })
          .then((data) => checkOk(data, 'Could not save description'))
      }
      saveDescription(row.id, input.value).then(() => {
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

function formatDuration (millis) {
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

// A time to live (> 0) that ends before "now" makes the server close the session right away.
function expiresImmediately (row, field, minutes) {
  const ttl = parseFloat(minutes) * 60000
  return field === 'timeToLive' && ttl > 0 && row.started != null && row.started + ttl <= Date.now()
}

function confirmImmediateExpiry (row) {
  const dialog = $('ttl-warning-dialog')
  const elapsed = formatDuration(Date.now() - row.started)
  $('ttl-warning-text').textContent =
    `This session started ${elapsed} ago. The new time to live is shorter than that, ` +
    'so the session will be closed immediately' +
    (row.current ? ' and you will be logged out of the current Session Manager.' : '.')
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

function timeoutCell (row, field, payloadField) {
  const td = el('td')
  const editBtn = el('button', { type: 'button', textContent: 'Edit' })

  editBtn.addEventListener('click', () => {
    const input = el('input', {
      className: 'timeout-input',
      type: 'number',
      min: 1,
      step: 'any',
      value: row[field] > 0 ? Math.max(1, Math.round(row[field] / 60000)) : '',
      title: 'minutes'
    })
    const save = el('button', { type: 'button', textContent: 'Save' })
    const cancel = el('button', { type: 'button', textContent: 'Cancel' })

    save.addEventListener('click', () => {
      const proceed = expiresImmediately(row, field, input.value)
        ? confirmImmediateExpiry(row)
        : Promise.resolve(true)
      proceed.then((ok) => {
        if (!ok) {
          return loadSessions().then(() => null)
        }
        function saveTimeout (id, payloadField, value) {
          return post(`api/sessions/${id}/timeouts/`, { [payloadField]: value })
            .then((data) => checkOk(data, 'Could not update timeout'))
        }
        return saveTimeout(row.id, payloadField, input.value).then(() => {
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

  td.append(fieldLine([formatDuration(row[field])]), actionLine([editBtn]))
  return td
}

function endsOn (row) {
  if (!row.started || !(row.timeToLive > 0)) {
    return 'n/a'
  }
  return new Date(row.started + row.timeToLive).toLocaleString()
}

function renderRows (rows) {
  $('select-all').checked = false
  updateRemoveButton()
  const bodyEl = $('sessions-body')
  if (!rows.length) {
    bodyEl.replaceChildren(el('tr', {}, [el('td', { colSpan: 9, textContent: 'No open sessions.' })]))
    return
  }
  bodyEl.replaceChildren(...rows.map((row) => {
    const checkbox = el('input', { type: 'checkbox', disabled: row.current })
    checkbox.dataset.id = row.id
    checkbox.title = row.current ? 'The current session cannot be removed' : ''
    const selectCell = el('td', {}, [checkbox])
    if (row.current) {
      selectCell.prepend(el('span', { className: 'badge', textContent: 'current' }))
    }
    return el('tr', {}, [
      selectCell,
      descriptionCell(row),
      uuidCell(row),
      el('td', {
        textContent: row.group || 'unknown',
        title: row.group ? '' : 'The group could not be determined for this session'
      }),
      el('td', { textContent: row.userAgent || 'n/a' }),
      el('td', { textContent: row.started ? new Date(row.started).toLocaleString() : 'n/a' }),
      el('td', { textContent: endsOn(row) }),
      timeoutCell(row, 'timeToLive', 'timeToLiveMinutes'),
      timeoutCell(row, 'timeToIdle', 'timeToIdleMinutes')
    ])
  }))
}

function selectedIds () {
  return Array.from($('sessions-body').querySelectorAll('input[type=checkbox]:checked'))
    .map((cb) => parseInt(cb.dataset.id, 10))
}

function updateRemoveButton () {
  $('remove-selected').disabled = selectedIds().length === 0
}

function loadSessions () {
  function fetchSessions () {
    return fetch('api/sessions/', { credentials: 'same-origin' })
      .then(parseJson)
      .then((data) => checkOk(data, 'Could not load sessions').sessions)
  }
  return fetchSessions()
    .then(renderRows)
    .catch((err) => setStatus(`Load error: ${err.message}`, true))
}

function removeSelected () {
  const ids = selectedIds()
  if (!ids.length || !confirm(`Remove ${ids.length} selected session(s)?`)) {
    return
  }
  // Returns the raw response: partial failures are reported per session by the caller.
  function deleteSessions (ids) {
    return post('api/sessions/delete/', { ids })
  }
  deleteSessions(ids).then((data) => {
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
  function fetchGroups () {
    return fetch('api/groups/', { credentials: 'same-origin' })
      .then(parseJson)
      .then((data) => checkOk(data, 'Could not load groups'))
  }
  return fetchGroups().then((data) => {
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

function openCreateDialog () {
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

function closeCreateDialog () {
  $('create-form').reset()
  $('create-dialog').close()
}

function submitCreate (event) {
  event.preventDefault()
  const submit = $('create-submit')
  const payload = {
    group: $('create-group').value,
    description: $('create-description').value,
    timeToLiveMinutes: $('create-ttl').value,
    timeToIdleMinutes: $('create-idle').value
  }
  submit.disabled = true
  function createSession (payload) {
    return post('api/sessions/create/', payload)
      .then((data) => checkOk(data, 'Could not create session'))
  }
  createSession(payload).then(() => {
    closeCreateDialog()
    setStatus('Session created', false)
    return loadSessions()
  }).catch((err) => {
    $('create-error').textContent = err.message
  }).finally(() => {
    submit.disabled = false
  })
}

document.getElementById('create').addEventListener('click', openCreateDialog)
document.getElementById('create-cancel').addEventListener('click', closeCreateDialog)
document.getElementById('create-form').addEventListener('submit', submitCreate)
document.getElementById('welcome').textContent = `Signed in as ${window.PARAMS.firstName} ${window.PARAMS.lastName}`
document.getElementById('refresh').addEventListener('click', loadSessions)
removeBtn.classList.add('danger')
removeBtn.addEventListener('click', removeSelected)
document.getElementById('sessions-body').addEventListener('change', updateRemoveButton)

function toggleSelectAll () {
  const selectAll = $('select-all')
  $('sessions-body').querySelectorAll('input[type=checkbox]:not(:disabled)')
    .forEach((cb) => { cb.checked = selectAll.checked })
  updateRemoveButton()
}

document.getElementById('select-all').addEventListener('change', toggleSelectAll)
loadSessions()
