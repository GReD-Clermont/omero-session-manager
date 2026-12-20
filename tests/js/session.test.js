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

test('requests decode the csrftoken cookie into the X-CSRFToken header', async () => {
  document.cookie = 'other=1'
  document.cookie = 'csrftoken=ab%2Bcd'
  const calls = mockFetch(() => ({ ok: true }))
  await new Session({ id: 1 }).saveTimeout('timeToLiveMinutes', '10')
  assert.equal(calls[0].init.headers['X-CSRFToken'], 'ab+cd')
})

test('requests send an empty CSRF token when the cookie is missing', async () => {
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

test('session updates send the CSRF token and a JSON body', async () => {
  document.cookie = 'csrftoken=secret'
  const calls = mockFetch(() => ({ ok: true }))
  await new Session({ id: 7 }).saveTimeout('timeToLiveMinutes', '45')
  const { url, init } = calls[0]
  assert.equal(url, 'api/sessions/7/')
  assert.equal(init.method, 'PATCH')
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

test('fetchSessions falls back to a generic message when the server gives none', async () => {
  mockFetch(() => ({ ok: false }))
  await assert.rejects(SessionManager.fetchSessions(), { message: 'Could not load sessions' })
})

test('fetchGroups resolves with the group list and current group', async () => {
  mockFetch(() => ({ ok: true, groups: ['a', 'b'], current: 'b' }))
  const data = await SessionManager.fetchGroups()
  assert.deepEqual(data.groups, ['a', 'b'])
  assert.equal(data.current, 'b')
})

test('fetchGroups rejects with a generic message when the server fails', async () => {
  mockFetch(() => ({ ok: false }))
  await assert.rejects(SessionManager.fetchGroups(), { message: 'Could not load groups' })
})

test('create posts the payload and rejects with the server message', async () => {
  const calls = mockFetch(() => ({ ok: false, error: 'quota' }))
  await assert.rejects(SessionManager.create({ group: 'g' }), { message: 'quota' })
  assert.equal(calls[0].url, 'api/sessions/')
  assert.equal(calls[0].init.method, 'POST')
  assert.deepEqual(JSON.parse(calls[0].init.body), { group: 'g' })
})

test('create falls back to a generic message', async () => {
  mockFetch(() => ({ ok: false }))
  await assert.rejects(SessionManager.create({}), { message: 'Could not create session' })
})

test('deleteMany sends the ids in a DELETE request and returns the raw response', async () => {
  const calls = mockFetch(() => ({ ok: true, closed: [3] }))
  const data = await SessionManager.deleteMany([3])
  assert.equal(calls[0].url, 'api/sessions/')
  assert.equal(calls[0].init.method, 'DELETE')
  assert.deepEqual(JSON.parse(calls[0].init.body), { ids: [3] })
  assert.deepEqual(data.closed, [3])
})

test('saveDescription rejects with a generic message on failure', async () => {
  mockFetch(() => ({ ok: false }))
  await assert.rejects(new Session({ id: 1 }).saveDescription('x'), { message: 'Could not save description' })
})

test('fetchUuid returns the uuid or a generic error', async () => {
  mockFetch(() => ({ ok: true, uuid: 'abc' }))
  assert.equal(await new Session({ id: 1 }).fetchUuid(), 'abc')
  mockFetch(() => ({ ok: false }))
  await assert.rejects(new Session({ id: 1 }).fetchUuid(), { message: 'Could not get UUID' })
})

test('saveTimeout rejects with a generic message on failure', async () => {
  mockFetch(() => ({ ok: false }))
  await assert.rejects(new Session({ id: 1 }).saveTimeout('timeToIdleMinutes', '5'), { message: 'Could not update timeout' })
})

test('endsAt is start plus TTL, or null without a TTL or start', () => {
  assert.equal(new Session({ started: 1000, timeToLive: 60000 }).endsAt, 61000)
  assert.equal(new Session({ started: 1000, timeToLive: 0 }).endsAt, null)
  assert.equal(new Session({ started: null, timeToLive: 60000 }).endsAt, null)
})
