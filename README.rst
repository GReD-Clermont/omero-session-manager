OMERO Session Manager
=====================

.. image:: https://codecov.io/gh/GReD-Clermont/omero-session-manager/graph/badge.svg?token=A0CPV1GW4D
 :target: https://codecov.io/gh/GReD-Clermont/omero-session-manager
|

OMERO.web app to manage sessions:

- list open sessions
- create a new session (``createUserSession``, optionally described, in a group, with optional timeouts)
- show and edit each session's time to live and idle timeout (``UpdateSessionTimeoutRequest``;
  the server caps values at its `configured maximum
  <https://omero.readthedocs.io/en/stable/sysadmins/config.html#omero-sessions-max-user-time-to-idle>`_
  and non-admins cannot disable a timeout)
- describe a session (``ISession`` cannot update ``Session.message``, so the description is stored
  in the session input environment under ``session_manager.description`` via ``setInput``)
- remove selected sessions (the current one is protected)
- UUIDs are masked like in a password manager: use **Show** (auto-hides after 10 s) or **Copy**

UUIDs are never part of the list response or the page. Sessions are addressed by
numeric id, and a UUID is only returned by ``POST api/sessions/<id>/uuid/`` on demand.

Install
-------

.. code-block:: bash

    pip install -e .
    omero config append omero.web.apps '"omero_session_manager"'

Restart ``omero-web`` and open ``http://localhost:4080/session_manager/``.

API
---

.. list-table::
   :header-rows: 1
   :widths: 10 20 35 35

   * - Method
     - Path
     - Purpose
     - Body
   * - GET
     - ``api/groups/``
     - list the user's groups
     - 
   * - GET
     - ``api/sessions/``
     - list sessions (no UUID)
     - 
   * - POST
     - ``api/sessions/``
     - create a new session
     - ``{"description": "...", "timeToLiveMinutes": 60, "timeToIdleMinutes": 10, "group": "..."}``
       (all optional; 0/empty = server default).
   * - PATCH
     - ``api/sessions/<id>/``
     - edit the description and/or timeout of the given session
     - ``{"description": "...", "timeToLiveMinutes": 60, "timeToIdleMinutes": 10}``
       (any subset; at least one field required).
   * - DELETE
     - ``api/sessions/<id>/``
     - close a single session (the current one is protected)
     - 
   * - DELETE
     - ``api/sessions/``
     - close multiple sessions (the current one is protected)
     - ``{"ids": [1, 2]}``
   * - POST
     - ``api/sessions/<id>/uuid/``
     - reveal one UUID
     - 

Tests
-----

Python (3.12+):
^^^^^^^^^^^^^^^

.. code-block:: bash

    pip install -e .
    python -m unittest discover -s tests -p "test_*.py"

With coverage report:

.. code-block:: bash

    pip install -e . --group coverage
    python -m pytest --cov --cov-report=xml

JavaScript (Node.js 22.22+, uses jsdom):
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

.. code-block:: bash

    npm ci
    npm run test


With coverage report:

.. code-block:: bash

    npm ci
    npm run test:coverage
