/*
 * SPDX-License-Identifier: GPL-2.0-or-later
 * Copyright (C) 2026 iGReD
 */

import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { installDom, mockFetch, SESSION_CELL_INDEX, waitFor } from './dom.js'
import {
  loadSessions,
  updateRemoveButton
} from '../../src/omero_session_manager/static/omero_session_manager/ui.js'

const ROW_A = {
  id: 1,
  user: 'ada',
  current: true,
  description: 'analysis',
  group: 'lab',
  userAgent: 'curl',
  started: Date.now() - 3600000,
  timeToLive: 7200000,
  timeToIdle: 0
}
const ROW_B = { id: 2, user: 'bob', current: false, description: '', group: '', started: null, timeToLive: 0, timeToIdle: 0 }

beforeEach(() => {
  installDom()
})

const body = () => document.getElementById('sessions-body')
const status = () => document.getElementById('status')

/** Serves the given sessions from the mocked API and loads them into the table. */
async function render (sessions) {
  mockFetch(() => ({ ok: true, sessions }))
  await loadSessions()
}

test('timeouts are formatted as min, h, d or none', async () => {
  await render([
    { ...ROW_B, id: 3, timeToLive: 30 * 60000, timeToIdle: 90 * 60000 },
    { ...ROW_B, id: 4, timeToLive: 2 * 1440 * 60000, timeToIdle: 0 }
  ])
  const rows = body().querySelectorAll('tr')
  assert.equal(rows[0].cells[SESSION_CELL_INDEX.TIME_TO_LIVE].querySelector('.field').textContent, '30 min')
  assert.equal(rows[0].cells[SESSION_CELL_INDEX.IDLE_TIMEOUT].querySelector('.field').textContent, '1.5 h')
  assert.equal(rows[1].cells[SESSION_CELL_INDEX.TIME_TO_LIVE].querySelector('.field').textContent, '2 d')
  assert.equal(rows[1].cells[SESSION_CELL_INDEX.IDLE_TIMEOUT].querySelector('.field').textContent, 'none')
})

test('endsAt is n/a without a start time or TTL', async () => {
  await render([ROW_A, ROW_B])
  const rows = body().querySelectorAll('tr')
  assert.equal(rows[0].cells[SESSION_CELL_INDEX.ENDS_AT].textContent, new Date(ROW_A.started + ROW_A.timeToLive).toLocaleString())
  assert.equal(rows[1].cells[SESSION_CELL_INDEX.ENDS_AT].textContent, 'n/a')
})

test('an empty list shows a placeholder', async () => {
  await render([])
  assert.equal(body().textContent, 'No open sessions.')
})

test('the user column shows the session owner', async () => {
  await render([ROW_A, ROW_B])
  const rows = body().querySelectorAll('tr')
  assert.equal(rows[0].cells[SESSION_CELL_INDEX.USER].textContent, 'ada')
  assert.equal(rows[1].cells[SESSION_CELL_INDEX.USER].textContent, 'bob')
})

test('the user column shows unknown when no owner is available', async () => {
  await render([{ ...ROW_B, user: '' }])
  const rows = body().querySelectorAll('tr')
  assert.equal(rows[0].cells[SESSION_CELL_INDEX.USER].textContent, 'unknown')
})

test('the current session checkbox is disabled and marked', async () => {
  await render([ROW_A, ROW_B])
  const rows = body().querySelectorAll('tr')
  assert.equal(rows.length, 2)
  assert.equal(rows[0].querySelector('input[type=checkbox]').disabled, true)
  assert.equal(rows[0].querySelector('.badge').textContent, 'current')
  assert.equal(rows[1].querySelector('input[type=checkbox]').disabled, false)
  assert.equal(rows[1].querySelector('.badge'), null)
  assert.equal(rows[1].cells[SESSION_CELL_INDEX.GROUP].textContent, 'unknown')
})

test('the remove button is enabled only when a session is checked', async () => {
  await render([ROW_A, ROW_B])
  const remove = document.getElementById('remove-selected')
  assert.equal(remove.disabled, true)
  body().querySelectorAll('input[type=checkbox]')[1].checked = true
  updateRemoveButton()
  assert.equal(remove.disabled, false)
})

test('loadSessions renders the fetched sessions', async () => {
  mockFetch(() => ({ ok: true, sessions: [ROW_A] }))
  await loadSessions()
  assert.equal(body().querySelectorAll('tr').length, 1)
})

test('loadSessions reports load errors in the status line', async () => {
  mockFetch(() => ({ ok: false, error: 'denied' }))
  await loadSessions()
  assert.equal(status().textContent, 'Load error: denied')
  assert.equal(status().className, 'status error')
})

test('saving a description patches it and reloads the list', async () => {
  await render([ROW_A])
  const calls = mockFetch((url, init) => (url === 'api/sessions/1/' && init.method === 'PATCH'
    ? { ok: true }
    : { ok: true, sessions: [{ ...ROW_A, description: 'new text' }] }))
  body().querySelector('button').click() // "Edit" on the description cell

  const input = body().querySelector('.description-input')
  assert.equal(input.value, 'analysis')
  input.value = 'new text'
  body().querySelectorAll('button')[0].click() // "Save"
  await waitFor(() => status().textContent === 'Session description saved')

  const save = calls.find((c) => c.url === 'api/sessions/1/' && c.init.method === 'PATCH')
  assert.deepEqual(JSON.parse(save.init.body), { description: 'new text' })
  assert.equal(calls.filter((c) => c.url === 'api/sessions/' && (!c.init.method || c.init.method === 'GET')).length, 1)
})
