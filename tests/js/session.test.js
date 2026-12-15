/*
 * SPDX-License-Identifier: GPL-2.0-or-later
 * Copyright (C) 2026 iGReD
 */

import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { installDom, mockFetch } from './dom.js'
import {
  Session,
  SessionManager
} from '../../src/omero_session_manager/static/omero_session_manager/session.js'

beforeEach(() => {
  installDom()
})

test('post decodes the csrftoken cookie into the X-CSRFToken header', async () => {
  document.cookie = 'other=1'
  document.cookie = 'csrftoken=ab%2Bcd'
  const calls = mockFetch(() => ({ ok: true }))
  await new Session({ id: 1 }).saveTimeout('timeToLiveMinutes', '10')
  assert.equal(calls[0].init.headers['X-CSRFToken'], 'ab+cd')
})

test('post sends an empty CSRF token when the cookie is missing', async () => {
  const calls = mockFetch(() => ({ ok: true }))
  await new Session({ id: 1 }).saveTimeout('timeToLiveMinutes', '10')
  assert.equal(calls[0].init.headers['X-CSRFToken'], '')
})

test('expiresImmediately is true only for a TTL that ends before now', () => {
  const started = Date.now() - 60 * 60000 // started one hour ago
  assert.equal(new Session({ started }).expiresImmediately('timeToLive', '30'), true)
  assert.equal(new Session({ started }).expiresImmediately('timeToLive', '120'), false)
  assert.equal(new Session({ started }).expiresImmediately('timeToLive', '0'), false)
  assert.equal(new Session({ started }).expiresImmediately('timeToIdle', '30'), false)
  assert.equal(new Session({ started: null }).expiresImmediately('timeToLive', '30'), false)
})

test('fetchSessions resolves with Session objects', async () => {
  mockFetch(() => ({ ok: true, sessions: [{ id: 1, description: 'x' }] }))
  const sessions = await SessionManager.fetchSessions()
  assert.equal(sessions.length, 1)
  assert.ok(sessions[0] instanceof Session)
  assert.equal(sessions[0].id, 1)
  assert.equal(sessions[0].description, 'x')
})

test('fetchSessions rejects with the server error message', async () => {
  mockFetch(() => ({ ok: false, error: 'boom' }))
  await assert.rejects(SessionManager.fetchSessions(), { message: 'boom' })
})

test('post sends the CSRF token and a JSON body', async () => {
  document.cookie = 'csrftoken=secret'
  const calls = mockFetch(() => ({ ok: true }))
  await new Session({ id: 7 }).saveTimeout('timeToLiveMinutes', '45')
  const { url, init } = calls[0]
  assert.equal(url, 'api/sessions/7/timeouts/')
  assert.equal(init.method, 'POST')
  assert.equal(init.headers['X-CSRFToken'], 'secret')
  assert.deepEqual(JSON.parse(init.body), { timeToLiveMinutes: '45' })
})

test('non-JSON error responses are reported with their HTTP status', async () => {
  mockFetch(() => new Response('<html>oops</html>', {
    status: 500,
    headers: { 'Content-Type': 'text/html' }
  }))
  await assert.rejects(SessionManager.fetchSessions(), { message: 'Unexpected response (HTTP 500)' })
})
