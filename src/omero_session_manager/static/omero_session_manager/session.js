/*
 * SPDX-License-Identifier: GPL-2.0-or-later
 * Copyright (C) 2026 iGReD
 */

// Server calls and their validation. Nothing here touches the DOM.

export function csrfToken () {
  const match = document.cookie.match(/(?:^|; )csrftoken=([^;]+)/)
  return match ? decodeURIComponent(match[1]) : ''
}

// An expired session makes OMERO redirect API calls to the login page (HTML, status 200).
// The redirect target is the login URL, so reuse it and ask it to return to this page.
export function parseJson (rsp) {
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

export function post (url, payload) {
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

function checkOk (data, fallback) {
  if (!data.ok) {
    throw new Error(data.error || fallback)
  }
  return data
}

// UUIDs are fetched only on demand and never kept in the DOM beyond the reveal timeout.
export function fetchUuid (id) {
  return post(`api/sessions/${id}/uuid/`).then((data) => checkOk(data, 'Could not get UUID').uuid)
}

export function saveDescription (id, description) {
  return post(`api/sessions/${id}/description/`, { description })
    .then((data) => checkOk(data, 'Could not save description'))
}

// A time to live (> 0) that ends before "now" makes the server close the session right away.
export function expiresImmediately (row, field, minutes) {
  const ttl = parseFloat(minutes) * 60000
  return field === 'timeToLive' && ttl > 0 && row.started != null && row.started + ttl <= Date.now()
}

export function saveTimeout (id, payloadField, value) {
  return post(`api/sessions/${id}/timeouts/`, { [payloadField]: value })
    .then((data) => checkOk(data, 'Could not update timeout'))
}

export function endsOn (row) {
  if (!row.started || !(row.timeToLive > 0)) {
    return 'n/a'
  }
  return new Date(row.started + row.timeToLive).toLocaleString()
}

export function fetchSessions () {
  return fetch('api/sessions/', { credentials: 'same-origin' })
    .then(parseJson)
    .then((data) => checkOk(data, 'Could not load sessions').sessions)
}

// Returns the raw response: partial failures are reported per session by the caller.
export function deleteSessions (ids) {
  return post('api/sessions/delete/', { ids })
}

export function fetchGroups () {
  return fetch('api/groups/', { credentials: 'same-origin' })
    .then(parseJson)
    .then((data) => checkOk(data, 'Could not load groups'))
}

export function createSession (payload) {
  return post('api/sessions/create/', payload)
    .then((data) => checkOk(data, 'Could not create session'))
}
