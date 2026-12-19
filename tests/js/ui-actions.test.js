/*
 * SPDX-License-Identifier: GPL-2.0-or-later
 * Copyright (C) 2026 iGReD
 */

import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { installDom, mockFetch, SESSION_CELL_INDEX, waitFor } from './dom.js'
import {
  closeCreateDialog,
  loadSessions,
  openCreateDialog,
  removeSelected,
  submitCreate,
  toggleSelectAll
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

const $ = (id) => document.getElementById(id)
const status = () => $('status').textContent
const createDialog = () => $('create-dialog')
const warningDialog = () => $('ttl-warning-dialog')

/** Returns the table row at index i. */
const row = (i) => $('sessions-body').querySelectorAll('tr')[i]

/** Returns the button with the given label inside the given cell of a row. */
function button (rowIndex, cellIndex, label) {
  return [...row(rowIndex).cells[cellIndex].querySelectorAll('button')].find((b) => b.textContent === label)
}

/**
 * Routes mocked API calls: the session list comes from `sessions`, and other URLs use `handlers[url]`
 * (or a plain success response when no handler is given).
 */
function route ({ sessions = [ROW_A, ROW_B], handlers = {} } = {}) {
  return mockFetch((url, init) => {
    if (url === 'api/sessions/' && (!init.method || init.method === 'GET')) {
      return { ok: true, sessions }
    }
    if (handlers[url]) {
      return handlers[url](init)
    }
    return { ok: true }
  })
}

/** Loads the table through the real list endpoint so the rendered rows match production. */
async function loadTable (sessions = [ROW_A, ROW_B], handlers = {}) {
  const calls = route({ sessions, handlers })
  await loadSessions()
  return calls
}

beforeEach(() => {
  installDom()
  Object.defineProperty(globalThis, 'navigator', {
    value: { clipboard: { writeText: () => Promise.resolve() } },
    configurable: true
  })
})

test('Show reveals the UUID and Hide masks it again', async () => {
  await loadTable([ROW_A], { 'api/sessions/1/uuid/': () => ({ ok: true, uuid: 'uuid-1' }) })
  button(0, SESSION_CELL_INDEX.UUID, 'Show').click()
  await waitFor(() => button(0, SESSION_CELL_INDEX.UUID, 'Hide'))
  assert.equal(row(0).cells[SESSION_CELL_INDEX.UUID].querySelector('.uuid').textContent, 'uuid-1')
  button(0, SESSION_CELL_INDEX.UUID, 'Hide').click()
  assert.equal(button(0, SESSION_CELL_INDEX.UUID, 'Show').textContent, 'Show')
  assert.notEqual(row(0).cells[SESSION_CELL_INDEX.UUID].querySelector('.uuid').textContent, 'uuid-1')
})

test('a failed UUID reveal reports the error in the status line', async () => {
  await loadTable([ROW_A], { 'api/sessions/1/uuid/': () => ({ ok: false, error: 'no uuid' }) })
  button(0, SESSION_CELL_INDEX.UUID, 'Show').click()
  await waitFor(() => status() === 'no uuid')
  assert.equal(status(), 'no uuid')
  assert.equal($('status').className, 'status error')
})

test('Copy writes the UUID to the clipboard', async () => {
  const written = []
  Object.defineProperty(globalThis, 'navigator', {
    value: { clipboard: { writeText: (t) => { written.push(t); return Promise.resolve() } } },
    configurable: true
  })
  await loadTable([ROW_A], { 'api/sessions/1/uuid/': () => ({ ok: true, uuid: 'uuid-2' }) })
  button(0, SESSION_CELL_INDEX.UUID, 'Copy').click()
  await waitFor(() => status() === 'UUID copied to clipboard')
  assert.deepEqual(written, ['uuid-2'])
})

test('a clipboard failure is reported in the status line', async () => {
  Object.defineProperty(globalThis, 'navigator', {
    value: { clipboard: { writeText: () => Promise.reject(new Error('denied')) } },
    configurable: true
  })
  await loadTable([ROW_A], { 'api/sessions/1/uuid/': () => ({ ok: true, uuid: 'uuid-3' }) })
  button(0, SESSION_CELL_INDEX.UUID, 'Copy').click()
  await waitFor(() => status() === 'denied')
  assert.equal($('status').className, 'status error')
})

test('Add description is shown when the session has none, and Cancel restores the list', async () => {
  const calls = await loadTable([ROW_B])
  assert.equal(button(0, SESSION_CELL_INDEX.DESCRIPTION, 'Add description').textContent, 'Add description')
  button(0, SESSION_CELL_INDEX.DESCRIPTION, 'Add description').click()
  assert.equal(row(0).querySelector('.description-input').value, '')
  button(0, SESSION_CELL_INDEX.DESCRIPTION, 'Cancel').click()
  await waitFor(() => !row(0)?.querySelector('.description-input'))
  assert.equal(calls.filter((c) => c.url === 'api/sessions/').length, 2)
})

test('Enter in the description input saves and Escape cancels', async () => {
  const calls = await loadTable([ROW_A])
  button(0, SESSION_CELL_INDEX.DESCRIPTION, 'Edit').click()
  const input = row(0).querySelector('.description-input')
  input.value = 'renamed'
  input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }))
  await waitFor(() => !row(0).querySelector('.description-input'))
  assert.equal(calls.some((c) => c.url === 'api/sessions/1/' && c.init.method === 'PATCH'), false)

  button(0, SESSION_CELL_INDEX.DESCRIPTION, 'Edit').click()
  row(0).querySelector('.description-input').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }))
  await waitFor(() => status() === 'Session description saved')
  assert.equal(calls.filter((c) => c.url === 'api/sessions/1/' && c.init.method === 'PATCH').length, 1)
})

test('a failed description save is reported in the status line', async () => {
  await loadTable([ROW_A], { 'api/sessions/1/': () => ({ ok: false, error: 'too long' }) })
  button(0, SESSION_CELL_INDEX.DESCRIPTION, 'Edit').click()
  button(0, SESSION_CELL_INDEX.DESCRIPTION, 'Save').click()
  await waitFor(() => status() === 'too long')
  assert.equal($('status').className, 'status error')
})

test('the timeout editor shows the current value in minutes and saves it', async () => {
  const calls = await loadTable([ROW_A])
  button(0, SESSION_CELL_INDEX.TIME_TO_LIVE, 'Edit').click()
  const input = row(0).querySelector('.timeout-input')
  assert.equal(input.value, '120')
  input.value = '90'
  button(0, SESSION_CELL_INDEX.TIME_TO_LIVE, 'Save').click()
  await waitFor(() => status() === 'Timeout updated')
  const save = calls.find((c) => c.url === 'api/sessions/1/' && c.init.method === 'PATCH')
  assert.deepEqual(JSON.parse(save.init.body), { timeToLiveMinutes: '90' })
})

test('Enter and Escape work in the timeout editor', async () => {
  const calls = await loadTable([ROW_A])
  button(0, SESSION_CELL_INDEX.IDLE_TIMEOUT, 'Edit').click()
  row(0).querySelector('.timeout-input').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }))
  await waitFor(() => !row(0).querySelector('.timeout-input'))
  assert.equal(calls.some((c) => c.url === 'api/sessions/1/' && c.init.method === 'PATCH'), false)

  button(0, SESSION_CELL_INDEX.IDLE_TIMEOUT, 'Edit').click()
  row(0).querySelector('.timeout-input').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }))
  await waitFor(() => status() === 'Timeout updated')
  const save = calls.find((c) => c.url === 'api/sessions/1/' && c.init.method === 'PATCH')
  assert.deepEqual(JSON.parse(save.init.body), { timeToIdleMinutes: '' })
})

test('a failed timeout save is reported in the status line', async () => {
  await loadTable([ROW_A], { 'api/sessions/1/': () => ({ ok: false }) })
  button(0, SESSION_CELL_INDEX.TIME_TO_LIVE, 'Edit').click()
  button(0, SESSION_CELL_INDEX.TIME_TO_LIVE, 'Save').click()
  await waitFor(() => status() === 'Could not update timeout')
  assert.equal($('status').className, 'status error')
})

test('cancelling the timeout editor restores the list without saving', async () => {
  const calls = await loadTable([ROW_A])
  button(0, SESSION_CELL_INDEX.TIME_TO_LIVE, 'Edit').click()
  button(0, SESSION_CELL_INDEX.TIME_TO_LIVE, 'Cancel').click()
  await waitFor(() => !row(0).querySelector('.timeout-input'))
  assert.equal(calls.some((c) => c.url === 'api/sessions/1/' && c.init.method === 'PATCH'), false)
})

test('shortening the TTL below the session age asks for confirmation before saving', async () => {
  const calls = await loadTable([ROW_A])
  button(0, SESSION_CELL_INDEX.TIME_TO_LIVE, 'Edit').click()
  row(0).querySelector('.timeout-input').value = '30'
  button(0, SESSION_CELL_INDEX.TIME_TO_LIVE, 'Save').click()
  await waitFor(() => warningDialog().open)
  assert.match($('ttl-warning-text').textContent, /logged out of the current Session Manager/)
  $('ttl-warning-confirm').click()
  await waitFor(() => status() === 'Timeout updated')
  assert.equal(calls.some((c) => c.url === 'api/sessions/1/' && c.init.method === 'PATCH'), true)
  assert.equal(warningDialog().open, false)
})

test('cancelling the expiry warning leaves the timeout unchanged', async () => {
  const calls = await loadTable([ROW_A])
  button(0, SESSION_CELL_INDEX.TIME_TO_LIVE, 'Edit').click()
  row(0).querySelector('.timeout-input').value = '30'
  button(0, SESSION_CELL_INDEX.TIME_TO_LIVE, 'Save').click()
  await waitFor(() => warningDialog().open)
  $('ttl-warning-cancel').click()
  await waitFor(() => !warningDialog().open)
  await waitFor(() => !row(0).querySelector('.timeout-input'))
  assert.equal(calls.some((c) => c.url === 'api/sessions/1/' && c.init.method === 'PATCH'), false)
})

test('dismissing the expiry warning with Escape counts as cancel', async () => {
  const calls = await loadTable([ROW_A])
  button(0, SESSION_CELL_INDEX.TIME_TO_LIVE, 'Edit').click()
  row(0).querySelector('.timeout-input').value = '30'
  button(0, SESSION_CELL_INDEX.TIME_TO_LIVE, 'Save').click()
  await waitFor(() => warningDialog().open)
  const cancelEvent = new window.Event('cancel', { cancelable: true })
  warningDialog().dispatchEvent(cancelEvent)
  await waitFor(() => !warningDialog().open)
  assert.equal(calls.some((c) => c.url === 'api/sessions/1/' && c.init.method === 'PATCH'), false)
})

test('removeSelected does nothing when the user declines', async () => {
  const calls = await loadTable([ROW_B])
  window.confirm = () => false
  row(0).querySelector('input[type=checkbox]').checked = true
  removeSelected()
  assert.equal(calls.some((c) => c.init.method === 'DELETE'), false)
})

test('removeSelected deletes the checked sessions and reloads', async () => {
  const calls = await loadTable([ROW_B], {
    'api/sessions/': () => ({ ok: true, closed: [2] })
  })
  window.confirm = () => true
  row(0).querySelector('input[type=checkbox]').checked = true
  removeSelected()
  await waitFor(() => status() === 'Removed 1 session(s)')
  const del = calls.find((c) => c.url === 'api/sessions/' && c.init.method === 'DELETE')
  assert.deepEqual(JSON.parse(del.init.body), { ids: [2] })
  assert.equal(calls.filter((c) => c.url === 'api/sessions/' && (!c.init.method || c.init.method === 'GET')).length, 2)
})

test('removeSelected reports per-session errors', async () => {
  await loadTable([ROW_B], {
    'api/sessions/': () => ({ ok: true, closed: [], errors: [{ error: 'busy' }, { error: 'gone' }] })
  })
  window.confirm = () => true
  row(0).querySelector('input[type=checkbox]').checked = true
  removeSelected()
  await waitFor(() => status() === 'busy; gone')
  assert.equal($('status').className, 'status error')
})

test('removeSelected reports a failed removal', async () => {
  await loadTable([ROW_B], { 'api/sessions/': () => ({ ok: false }) })
  window.confirm = () => true
  row(0).querySelector('input[type=checkbox]').checked = true
  removeSelected()
  await waitFor(() => status() === 'Removal failed')
})

test('select-all checks every session that is not the current one', async () => {
  await loadTable([ROW_A, ROW_B])
  const selectAll = $('select-all')
  selectAll.checked = true
  toggleSelectAll()
  const boxes = row(0).querySelector('input[type=checkbox]')
  assert.equal(boxes.disabled, true)
  assert.equal(boxes.checked, false)
  assert.equal(row(1).querySelector('input[type=checkbox]').checked, true)
  assert.equal($('remove-selected').disabled, false)
})

test('opening the create dialog loads groups and preselects the current one', async () => {
  mockFetch(() => ({ ok: true, groups: ['alpha', 'beta'], current: 'beta' }))
  openCreateDialog()
  const createGroup = $('create-group')
  await waitFor(() => createGroup.options.length === 2)
  assert.equal(createGroup.value, 'beta')
  assert.equal($('create-dialog').open, true)
})

test('a group loading failure is shown in the create dialog', async () => {
  mockFetch(() => ({ ok: false, error: 'no groups' }))
  openCreateDialog()
  await waitFor(() => $('create-error').textContent === 'no groups')
})

test('closing the create dialog resets the form', async () => {
  createDialog().showModal()
  const createDescription = $('create-description')
  createDescription.value = 'draft'
  closeCreateDialog()
  assert.equal(createDescription.value, '')
  assert.equal(createDialog().open, false)
})

test('submitting the create form creates the session and reloads the list', async () => {
  const calls = route({ handlers: { 'api/sessions/': () => ({ ok: true }) } })
  createDialog().showModal()
  $('create-description').value = 'new run'
  $('create-ttl').value = '60'
  $('create-idle').value = '15'
  let prevented = false
  submitCreate({ preventDefault: () => { prevented = true } })
  await waitFor(() => status() === 'Session created')
  assert.equal(prevented, true)
  const create = calls.find((c) => c.url === 'api/sessions/' && c.init.method === 'POST')
  assert.deepEqual(JSON.parse(create.init.body), {
    group: '',
    description: 'new run',
    timeToLiveMinutes: '60',
    timeToIdleMinutes: '15'
  })
  assert.equal(createDialog().open, false)
  await waitFor(() => $('create-submit').disabled === false)
})

test('a failed create keeps the dialog open and shows the error', async () => {
  route({ handlers: { 'api/sessions/': () => ({ ok: false, error: 'quota' }) } })
  createDialog().showModal()
  submitCreate({ preventDefault: () => {} })
  await waitFor(() => $('create-error').textContent === 'quota')
  await waitFor(() => $('create-submit').disabled === false)
  assert.equal(createDialog().open, true)
})
