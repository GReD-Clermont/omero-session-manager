/*
 * SPDX-License-Identifier: GPL-2.0-or-later
 * Copyright (C) 2026 iGReD
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { installDom, mockFetch, waitFor } from './dom.js'

test('app.js wires the page and loads the session list on start', async () => {
  installDom()
  window.PARAMS = { firstName: 'Ada', lastName: 'Lovelace' }
  const calls = mockFetch(() => ({ ok: true, sessions: [] }))

  await import('../../src/omero_session_manager/static/omero_session_manager/app.js')

  assert.equal(document.getElementById('welcome').textContent, 'Signed in as Ada Lovelace')
  await waitFor(() => document.getElementById('sessions-body').textContent === 'No open sessions.')
  assert.equal(calls[0].url, 'api/sessions/')
  assert.equal(document.getElementById('remove-selected').classList.contains('danger'), true)
})
