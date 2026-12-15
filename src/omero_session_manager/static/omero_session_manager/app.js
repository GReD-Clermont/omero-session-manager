/*
 * SPDX-License-Identifier: GPL-2.0-or-later
 * Copyright (C) 2026 iGReD
 */

// Page bootstrap: connects DOM events to the UI handlers and loads the initial data.
import {
  closeCreateDialog,
  loadSessions,
  openCreateDialog,
  removeSelected,
  submitCreate,
  toggleSelectAll,
  updateRemoveButton
} from './ui.js'

const removeBtn = document.getElementById('remove-selected')

document.getElementById('create').addEventListener('click', openCreateDialog)
document.getElementById('create-cancel').addEventListener('click', closeCreateDialog)
document.getElementById('create-form').addEventListener('submit', submitCreate)
document.getElementById('welcome').textContent = `Signed in as ${window.PARAMS.firstName} ${window.PARAMS.lastName}`
document.getElementById('refresh').addEventListener('click', loadSessions)
removeBtn.classList.add('danger')
removeBtn.addEventListener('click', removeSelected)
document.getElementById('sessions-body').addEventListener('change', updateRemoveButton)
document.getElementById('select-all').addEventListener('change', toggleSelectAll)
loadSessions()
