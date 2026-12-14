#  SPDX-License-Identifier: GPL-2.0-or-later
#  Copyright (C) 2026 iGReD

from importlib.metadata import version

import omero_session_manager


def test_version_matches_metadata() -> None:
    """Ensure package __version__ matches installed distribution metadata."""
    assert omero_session_manager.__version__ == version("omero-session-manager")
