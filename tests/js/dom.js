/*
 * SPDX-License-Identifier: GPL-2.0-or-later
 * Copyright (C) 2026 iGReD
 */

// Shared jsdom fixture for the front-end tests. Element IDs must match index.html.
import { JSDOM } from 'jsdom'

export const SESSION_CELL_INDEX = {
  USER: 1,
  GROUP: 2,
  DESCRIPTION: 4,
  ENDS_AT: 6,
  TIME_TO_LIVE: 7,
  IDLE_TIMEOUT: 8,
  UUID: 9,
}

const BODY = `
  <div id="welcome"></div>
  <button id="create">Create</button>
  <button id="refresh">Refresh</button>
  <button id="remove-selected">Remove</button>
  <input type="checkbox" id="select-all">
  <table><tbody id="sessions-body"></tbody></table>
  <div id="status"></div>
  <dialog id="create-dialog">
    <form id="create-form">
      <select id="create-group"></select>
      <input id="create-description">
      <input id="create-ttl">
      <input id="create-idle">
      <div id="create-error"></div>
      <button id="create-submit" type="submit">Create</button>
      <button id="create-cancel" type="button">Cancel</button>
    </form>
  </dialog>
  <dialog id="ttl-warning-dialog">
    <p id="ttl-warning-text"></p>
    <button id="ttl-warning-confirm">Confirm</button>
    <button id="ttl-warning-cancel">Cancel</button>
  </dialog>`

// jsdom does not implement <dialog> modal methods.
function stubDialogs (doc) {
  doc.querySelectorAll('dialog').forEach((d) => {
    d.showModal = () => { d.open = true }
    d.close = () => { d.open = false }
  })
}

export function installDom () {
  const dom = new JSDOM(`<!doctype html><html><body>${BODY}</body></html>`, {
    url: 'http://localhost/omero_session_manager/'
  })
  globalThis.window = dom.window
  globalThis.document = dom.window.document
  stubDialogs(dom.window.document)
  return dom
}

// Polls until predicate() is true, for assertions after fetch-driven UI updates.
export async function waitFor (predicate, timeoutMs = 1000) {
  const start = Date.now()
  while (!predicate()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('waitFor timed out')
    }
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
}

// Replaces fetch with handler(url, init), which returns a JSON-serialisable body or a Response.
export function mockFetch (handler) {
  const calls = []
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url, init })
    const result = await handler(url, init)
    if (result instanceof Response) {
      return result
    }
    return new Response(JSON.stringify(result), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    })
  }
  return calls
}
