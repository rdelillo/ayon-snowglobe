# The standalone viewer

`viewer.py` shows the snow globe of any AYON server from a checkout of this repository, read-only.
Nothing is installed on the server.

```sh
cd frontend && npm ci && cd ..
python viewer.py
```

It uses Python's standard library only (3.9+). It serves the built page on http://localhost:5180
(building it first if `frontend/dist` is missing) and passes the page's requests on to the AYON
server with your credentials, which never reach the page. Only reading goes through: GraphQL queries
and GET requests; anything else is refused, and comments are not offered. Only this computer can
reach the relay.

## Logging in

The page asks for the server's address, then opens AYON's own login page, SSO included, as the AYON
launcher does (AYON 1.3.2 and up). Once you are logged in, AYON hands the session back to the viewer,
which keeps it in memory only, and the page offers the projects you can see. The last server and
project are remembered in `~/.snow-globe-viewer.json`; the session never is.

AYON ties a session to the address it was made from. On a network with several ways out to the
internet, the viewer's requests may leave from another address than the browser's, and AYON refuses
the session ("Client IP mismatch"); the page then says so. Use the key of a service user that can
read the project instead, which is tied to no address: type it in the page's optional key field
(kept in memory only), or give it with `--api-key` or the `AYON_API_KEY` environment variable, as
for a screen left on its own.

## Options

| Option | Meaning |
| --- | --- |
| `--server URL` | The AYON server, as `https://ayon.example.com`; asked on the page otherwise |
| `--project NAME` | The project to show; offered on the page otherwise |
| `--api-key KEY` | A service user's key, instead of logging in; defaults to `$AYON_API_KEY` |
| `--port N` | The local port, 5180 by default |
| `--build` | Rebuild the page first, as after changing it |
| `--no-browser` | Do not open the page |
| `--verbose` | Tell every request in the terminal, sessions and keys hidden |

## What it asks of the server

Live events do not go through the relay: the page asks the server for new versions every 15 s and
for the whole day every 2 minutes, about one light query every 15 s, less than an AYON tab left
open. A page out of sight asks nothing. See [footprint.md](footprint.md).
