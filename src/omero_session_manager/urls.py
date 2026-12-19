#  SPDX-License-Identifier: GPL-2.0-or-later
#  Copyright (C) 2026 iGReD

from django.urls import re_path

from . import views

urlpatterns = [
    re_path(r"^$", views.index, name="session_manager_index"),
    re_path(
        r"^api/groups/$",
        views.api_groups_list,
        name="session_manager_groups"
    ),
    re_path(
        r"^api/sessions/$",
        views.api_sessions,
        name="session_manager_sessions"
    ),
    re_path(
        r"^api/sessions/(?P<session_id>\d+)/$",
        views.api_session_detail,
        name="session_manager_session_detail"
    ),
    re_path(
        r"^api/sessions/(?P<session_id>\d+)/uuid/$",
        views.api_session_uuid,
        name="session_manager_session_uuid",
    ),
]
