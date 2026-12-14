#  SPDX-License-Identifier: GPL-2.0-or-later
#  Copyright (C) 2026 iGReD

from django.apps import AppConfig


class SessionManagerAppConfig(AppConfig):
    """Django app config for the session_manager app."""
    name = "omero_session_manager"
    label = "session_manager"