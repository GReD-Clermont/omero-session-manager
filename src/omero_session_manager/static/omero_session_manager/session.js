/*
 * SPDX-License-Identifier: GPL-2.0-or-later
 * Copyright (C) 2026 iGReD
 */

// Server calls and their validation. Nothing here touches the DOM.

/**
 * Returns the CSRF token from the cookie, or an empty string if not found.
 * @returns {string} The CSRF token from the cookie, or an empty string if not found.
 */
function csrfToken () {
  const match = document.cookie.match(/(?:^|; )csrftoken=([^;]+)/)
  return match ? decodeURIComponent(match[1]) : ''
}

/**
 * Parses the server response as JSON if possible, otherwise redirects to the login page.
 * An expired session makes OMERO redirect API calls to the login page (HTML, status 200).
 * The redirect target is the login URL, so reuse it and ask it to return to this page.
 * @param rsp The server response to parse.
 * @returns {Promise<unknown>} The parsed JSON response, or a promise that never resolves if the page is navigating away.
 */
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

/**
 * Sends an HTTP request with the given method and payload, and returns a promise that resolves to the parsed JSON response.
 * @param url The URL to send the request to.
 * @param method The HTTP method (GET, POST, PATCH, DELETE).
 * @param payload The payload to send in the request body (default is an empty object, ignored for GET).
 * @returns {Promise<unknown>} The parsed JSON response from the server.
 */
function request (url, method = 'GET', payload = null) {
  const init = {
    method,
    credentials: 'same-origin',
    headers: {
      'X-CSRFToken': csrfToken()
    }
  }
  if (method !== 'GET' && payload !== null) {
    init.headers['Content-Type'] = 'application/json'
    init.body = JSON.stringify(payload)
  }
  return fetch(url, init).then(parseJson)
}

/**
 * Checks that the server response has ok=true, otherwise throws an error with the given fallback message.
 * @param data The server response.
 * @param fallback A fallback error message to use if the server response does not contain an error message.
 * @returns {*} The server response if ok=true, otherwise throws an error.
 */
function checkOk (data, fallback) {
  if (!data.ok) {
    throw new Error(data.error || fallback)
  }
  return data
}

export class SessionManager {
  /**
   * Fetches the list of groups from the server.
   * @returns {Promise<*>} The parsed JSON response from the server containing the list of groups.
   */
  static fetchGroups () {
    return fetch('api/groups/', { credentials: 'same-origin' })
      .then(parseJson)
      .then((data) => checkOk(data, 'Could not load groups'))
  }

  /**
   * Fetches the list of sessions from the server and returns an array of Session instances.
   * @returns {Promise<Session[]>} A promise that resolves to an array of Session instances.
   */
  static fetchSessions () {
    return fetch('api/sessions/', { credentials: 'same-origin' })
      .then(parseJson)
      .then((data) => checkOk(data, 'Could not load sessions').sessions.map((s) => new Session(s)))
  }

  /**
   * Creates a new session on the server and returns a Session instance.
   * @param payload The payload to send in the request body for creating the session.
   * @returns {Promise<*>} The checked response data.
   */
  static create (payload) {
    return request('api/sessions/', 'POST', payload)
      .then((data) => checkOk(data, 'Could not create session'))
  }

  /**
   * Deletes the given sessions on the server.
   * @param ids An array of session IDs to delete.
   * @returns {Promise<*>} The raw response: partial failures are reported per session by the caller.
   */
  static deleteMany (ids) {
    return request('api/sessions/', 'DELETE', { ids })
  }
}

export class Session {
  /** @type {number} */ id
  /** @type {string} */ user
  /** @type {?string} */ group
  /** @type {number} milliseconds, 0 means none */ timeToLive
  /** @type {number} milliseconds, 0 means none */ timeToIdle
  /** @type {string} */ description
  /** @type {string} */ userAgent
  /** @type {?number} epoch milliseconds */ started
  /** @type {boolean} */ current

  /**
   * Creates a Session instance from the server data.
   * Copies the server fields onto the instance (they overwrite the declarations above).
   * @param data The server data representing the session.
   */
  constructor (data) {
    Object.assign(this, data)
  }

  /**
   * Returns the epoch milliseconds when the session expires, or null if it has no TTL or started.
   * @returns {?number} See above.
   */
  get endsAt () {
    return this.#endsAt(this.timeToLive)
  }

  /**
   * Returns a promise that resolves to the session's UUID, or rejects if the server call fails.
   * UUIDs are fetched only on demand and never kept in the DOM beyond the reveal timeout.
   * @returns {Promise<string>} See above.
   * */
  fetchUuid () {
    return request(`api/sessions/${this.id}/uuid/`, 'POST')
      .then((data) => checkOk(data, 'Could not get UUID').uuid)
  }

  /**
   * Patches the session on the server with the given fields.
   * @param patch An object with fields to update (description, timeToLiveMinutes, timeToIdleMinutes).
   * @param error The error message when the server does not provide one.
   * @returns {Promise<*>} A promise that resolves to the server response.
   */
  update (patch, error = 'Could not update session') {
    return request(`api/sessions/${this.id}/`, 'PATCH', patch)
      .then((data) => checkOk(data, error))
  }

  /**
   * Saves the description to the server.
   * @param description The new description to save for the session.
   * @returns {Promise<*>} A promise that resolves to the server response after attempting to save the description.
   */
  saveDescription (description) {
    return this.update({ description }, 'Could not save description')
  }

  /**
   * Saves a timeout (timeToLive or timeToIdle) to the server.
   * @param payloadField The field name to update (either 'timeToLiveMinutes' or 'timeToIdleMinutes').
   * @param value The new timeout value in minutes to save for the session.
   * @returns {Promise<*>} A promise that resolves to the server response after attempting to save the timeout.
   */
  saveTimeout (payloadField, value) {
    return this.update({ [payloadField]: value }, 'Could not update timeout')
  }

  /**
   * Returns true if the given timeout field and value would make the session expire immediately.
   * @param field The timeout field to check (either 'timeToLive' or 'timeToIdle').
   * @param minutes The timeout value in minutes to check for immediate expiration.
   * @returns {boolean} See above.
   */
  expiresImmediately (field, minutes) {
    const end = this.#endsAt(parseFloat(minutes) * 60000)
    return field === 'timeToLive' && end != null && end <= Date.now()
  }

  /**
   * Returns the epoch milliseconds when the session expires with the given ttl, or null if it has no TTL or started.
   * @param ttl The time-to-live value in milliseconds to calculate the expiration time.
   * @returns {?number} See above.
   */
  #endsAt (ttl) {
    return this.started && ttl > 0 ? this.started + ttl : null
  }
}
