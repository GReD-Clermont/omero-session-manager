/*
 * SPDX-License-Identifier: GPL-2.0-or-later
 * Copyright (C) 2026 iGReD
 */

import { readFileSync, writeFileSync } from 'node:fs'

const init = readFileSync(new URL('src/omero_session_manager/__init__.py', import.meta.url), 'utf8')
const version = init.match(/^__version__\s*=\s*"([^"]+)"/m)?.[1]
if (!version) {
  throw new Error('__version__ not found in __init__.py')
}

const pkgUrl = new URL('package.json', import.meta.url)
const pkg = readFileSync(pkgUrl, 'utf8')
writeFileSync(pkgUrl, pkg.replace(/"version":\s*"[^"]*"/, `"version": "${version}"`))
console.log(`package.json version set to ${version}`)
