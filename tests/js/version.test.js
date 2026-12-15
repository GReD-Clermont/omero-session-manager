/*
 * SPDX-License-Identifier: GPL-2.0-or-later
 * Copyright (C) 2026 iGReD
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('package.json version matches the Python package version', () => {
  const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8'))
  const init = readFileSync(new URL('../../src/omero_session_manager/__init__.py', import.meta.url), 'utf8')
  const match = init.match(/^__version__\s*=\s*"([^"]+)"/m)
  assert.ok(match, '__version__ not found in __init__.py')
  assert.equal(pkg.version, match[1])
})
