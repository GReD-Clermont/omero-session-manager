/*
 * SPDX-License-Identifier: GPL-2.0-or-later
 * Copyright (C) 2026 iGReD
 */

// Server calls and their validation. Nothing here touches the DOM.

function csrfToken () {
  const match = document.cookie.match(/(?:^|; )csrftoken=([^;]+)/)
  return match ? decodeURIComponent(match[1]) : ''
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

function checkOk (data, fallback) {
  if (!data.ok) {
    throw new Error(data.error || fallback)
  }
  return data
}

export class SessionManager {
  static fetchGroups () {
    return fetch('api/groups/', { credentials: 'same-origin' })
      .then(parseJson)
      .then((data) => checkOk(data, 'Could not load groups'))
  }

  static fetchSessions () {
    return fetch('api/sessions/', { credentials: 'same-origin' })
      .then(parseJson)
      .then((data) => checkOk(data, 'Could not load sessions').sessions.map((s) => new Session(s)))
  }

  static create (payload) {
    return post('api/sessions/create/', payload)
      .then((data) => checkOk(data, 'Could not create session'))
  }

  // Returns the raw response: partial failures are reported per session by the caller.
  static deleteMany (ids) {
    return post('api/sessions/delete/', { ids })
  }
}

export class Session {
  // Copies the server fields (id, description, started, timeToLive, ...) onto the instance.
  /** @type {string} */ id
  /** @type {?string} */ group
  /** @type {number} milliseconds, 0 means none */ timeToLive
  /** @type {number} milliseconds, 0 means none */ timeToIdle
  /** @type {string} */ description
  /** @type {string} */ userAgent
  /** @type {?number} epoch milliseconds */ started
  /** @type {boolean} */ current

  // Copies the server fields onto the instance (they overwrite the declarations above).
  constructor (data) {
    Object.assign(this, data)
  }

  get endsAt () {
    return this.#endsAt(this.timeToLive)
  }

  // UUIDs are fetched only on demand and never kept in the DOM beyond the reveal timeout.
  fetchUuid () {
    return post(`api/sessions/${this.id}/uuid/`).then((data) => checkOk(data, 'Could not get UUID').uuid)
  }

  saveDescription (description) {
    return post(`api/sessions/${this.id}/description/`, { description })
      .then((data) => checkOk(data, 'Could not save description'))
  }

  saveTimeout (payloadField, value) {
    return post(`api/sessions/${this.id}/timeouts/`, { [payloadField]: value })
      .then((data) => checkOk(data, 'Could not update timeout'))
  }

  // A time to live (> 0) that ends before "now" makes the server close the session right away.
  expiresImmediately (field, minutes) {
    const end = this.#endsAt(parseFloat(minutes) * 60000)
    return field === 'timeToLive' && end != null && end <= Date.now()
  }

  #endsAt (ttl) {
    return this.started && ttl > 0 ? this.started + ttl : null
  }
}
