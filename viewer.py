"""Watch the snow globe of any AYON server from here, read-only: `python viewer.py`.

A small local server, with nothing but Python's own library: it serves the addon's page, and passes its requests on
to the AYON server with your credentials, which never reach the page. Only reading goes through: GraphQL queries and
GET requests. Nothing needs to be installed on the AYON server.

The page asks which server to watch, then opens AYON's own login page, SSO included, as the AYON launcher does: AYON
hands the session back to this relay, which keeps it in memory only. Then it offers the projects you can see. The last
server and project are remembered for next time (never the session). --server and --project skip the questions.

For a screen left on its own, use the key of a service user that can only read the project instead: --api-key, or the
AYON_API_KEY environment variable.

The page follows the server by asking it every so often (no live events through this relay): a light question for
new versions every 15 s, and the whole day every 2 minutes.
"""

from __future__ import annotations

import argparse
import html
import json
import os
import subprocess
import urllib.error
import urllib.request
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, unquote, urlencode, urlparse

ROOT = Path(__file__).parent
FRONTEND = ROOT / "frontend"
DIST = FRONTEND / "dist"
# The last server and project watched, for next time: never the session nor the key.
REMEMBERED = Path.home() / ".snow-globe-viewer.json"
# What the page may read through the relay: AYON's GraphQL, and its REST API by GET.
GRAPHQL, API = "/graphql", "/api/"
# Headers of an answer that are passed back to the page as they are.
KEPT = ("Cache-Control", "ETag", "Last-Modified")
READ_ONLY = b"This viewer only reads."
# Every request is told in the terminal, as to understand a login that does not come through.
VERBOSE = False


class State:
    """Which server and project are watched, and how the relay speaks to it: a service user's key, or a session."""

    def __init__(self, server: str | None, project: str | None, api_key: str | None, port: int):
        self.server, self.project, self.api_key, self.token, self.port = server, project, api_key, None, port
        # The key given on the command line, if any: kept when another server is chosen without one.
        self.given_key = api_key

    @property
    def is_signed_in(self) -> bool:
        return bool(self.api_key or self.token)

    @property
    def login_url(self) -> str:
        # AYON's login page sends the browser back here with the session, as it does for the launcher (AYON 1.3.2 and up).
        return f"{self.server}/?{urlencode({'auth_redirect': f'http://localhost:{self.port}/'})}"

    def sign(self, request: urllib.request.Request) -> None:
        # A plain name for this client: some proxies in front of AYON treat Python's own differently.
        request.add_header("User-Agent", "SnowGlobeViewer/1.0")
        if self.api_key:
            request.add_header("x-api-key", self.api_key)
        elif self.token:
            request.add_header("Authorization", f"Bearer {self.token}")

    def check(self) -> str:
        """Who AYON says the credentials are, as it says it: to tell in the terminal why a session is refused."""
        request = urllib.request.Request(f"{self.server}/api/users/me")
        self.sign(request)
        try:
            with urllib.request.urlopen(request, timeout=30) as answer:
                moved = f", moved to {answer.geturl()}" if answer.geturl() != request.full_url else ""
                return f"{answer.status}{moved}: {json.loads(answer.read()).get('name', '?')}"
        except urllib.error.HTTPError as error:
            return f"{error.code}: {error.read()[:300].decode('utf-8', 'replace')}"
        except (urllib.error.URLError, OSError, ValueError) as error:
            return f"no answer: {getattr(error, 'reason', error)}"

    def remember(self) -> None:
        try:
            REMEMBERED.write_text(json.dumps({"server": self.server, "project": self.project}))
        except OSError:
            pass

    @staticmethod
    def recalled() -> dict:
        try:
            return json.loads(REMEMBERED.read_text())
        except (OSError, ValueError):
            return {}


def page(title: str, body: str) -> bytes:
    """A small page in the addon's own dark style: the snow globe's warm black, brass for what can be pressed."""
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><title>{html.escape(title)} · Snow Globe</title>
<style>
html, body {{ margin: 0; height: 100%; background: #120d0a; color: #f4e9c8; font: 15px/1.5 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; }}
main {{ min-height: 100%; display: grid; place-content: center; justify-items: center; gap: 18px; padding: 24px; box-sizing: border-box; }}
h1 {{ margin: 0; font-size: 11px; font-weight: 500; letter-spacing: 0.22em; text-transform: uppercase; color: #b9a990; }}
form, nav {{ display: grid; gap: 10px; width: min(380px, 90vw); }}
label {{ font-size: 12px; color: #b9a990; }}
input {{ padding: 10px 14px; border-radius: 10px; border: 1px solid #f6efe024; background: #1c1612; color: #f4e9c8; font: inherit; }}
input:focus {{ outline: none; border-color: #d9b25f; }}
button, nav a {{ padding: 10px 14px; border-radius: 10px; border: 1px solid #d9b25f66; background: #2a2016; color: #f4e9c8; font: inherit;
  cursor: pointer; text-decoration: none; text-align: left; }}
button:hover, nav a:hover {{ border-color: #d9b25f; background: #34281b; }}
p {{ margin: 0; max-width: 380px; font-size: 12px; color: #8a7d6d; text-align: center; }}
.trouble {{ color: #e0a48c; }}
svg {{ width: 120px; }}
</style></head><body><main>
<svg viewBox="0 0 200 200" aria-hidden="true" fill="none" stroke="#d9b25f" stroke-width="1.1" stroke-linecap="round">
<path d="M 48 142 A 70 70 0 1 1 152 142"/><path d="M 40 150 Q 100 162 160 150 L 166 176 Q 100 190 34 176 Z"/>
<path d="M 37 163 Q 100 176 163 163"/><path d="M 84 181 L 116 181"/></svg>
<h1>{html.escape(title)}</h1>{body}</main></body></html>""".encode()


class Relay(SimpleHTTPRequestHandler):
    """The questions (which server, which project), the addon's page, and AYON's answers to what it may read."""

    def __init__(self, *args, state: State, **kwargs):
        self.state = state
        super().__init__(*args, directory=str(DIST), **kwargs)

    def do_GET(self):
        state, url = self.state, urlparse(self.path)
        query = {name: values[0] for name, values in parse_qs(url.query).items()}
        # Back from AYON's login page: the session comes as ?token=, kept here only, and the address is cleaned of it.
        if "token" in query and state.server and not state.api_key:
            # Read as it came: a + in it is a +, not a space.
            raw = next(part.split("=", 1)[1] for part in url.query.split("&") if part.startswith("token="))
            state.token = unquote(raw)
            if VERBOSE:
                print(f"Session handed back ({len(state.token)} characters). {state.server}/api/users/me says {state.check()}", flush=True)
            return self.go_to("/")
        if url.path == "/connect":
            return self.connect(query)
        if url.path == "/use":
            return self.use(query.get("project", ""))
        if url.path in ("/", "/index.html"):
            # The questions first: which server, then logged in, then which project.
            if not state.server:
                return self.ask_server()
            if not state.is_signed_in:
                return self.go_to(state.login_url)
            if not state.project:
                return self.ask_project()
        if url.path.endswith("/viewer.json"):
            body = json.dumps({"projectName": state.project, "server": state.server}).encode()
            return self.answer(200, body, "application/json")
        if self.path.startswith(API):
            return self.relay("GET")
        return super().do_GET()

    def ask_server(self, trouble: str = "", wants_key: bool = False):
        recalled = State.recalled()
        server = html.escape(recalled.get("server") or "")
        project = html.escape(recalled.get("project") or "")
        note = f'<p class="trouble">{html.escape(trouble)}</p>' if trouble else ""
        server = html.escape(self.state.server or "") or server
        # The key is sent in the form's body, never in an address: it stays out of the history and the logs.
        body = f"""<form action="/connect" method="post">
<label for="server">AYON server</label>
<input id="server" name="server" type="url" required placeholder="https://ayon.example.com" value="{server}"{"" if wants_key else " autofocus"}>
<label for="key">Service user API key · optional, instead of logging in</label>
<input id="key" name="key" type="password" autocomplete="off" placeholder="Log in on the server's page"{" autofocus" if wants_key else ""}>
<input name="project" type="hidden" value="{project}">
<button type="submit">Connect</button></form>{note}
<p>Read-only. Without a key you log in on the server's own page, SSO included. Nothing is kept on disk but the server and project.</p>"""
        return self.answer(200, page("Watch a snow globe", body), "text/html; charset=utf-8")

    def connect(self, query: dict):
        server = query.get("server", "").strip().rstrip("/")
        # Asked for another server: back to the question, the session and any key typed forgotten.
        if not server:
            self.state.server, self.state.project, self.state.token, self.state.api_key = None, None, None, self.state.given_key
            return self.go_to("/")
        if not server.startswith(("http://", "https://")):
            return self.ask_server("Give the server's whole address, with http:// or https://.")
        state = self.state
        # Another server: another session, and its own projects. A key typed is kept in memory only.
        if server != state.server:
            state.token = None
        state.api_key = query.get("key", "").strip() or state.given_key
        state.server, state.project = server, query.get("project") or None
        state.remember()
        return self.go_to("/")

    def ask_project(self):
        state = self.state
        try:
            projects = self.read_projects()
        except urllib.error.HTTPError as error:
            if error.code == 401:
                return self.refused(error.read()[:300].decode("utf-8", "replace"))
            return self.ask_server(f"{state.server} answered {error.code}.")
        except (urllib.error.URLError, OSError, ValueError) as error:
            return self.ask_server(f"{state.server} could not be reached: {getattr(error, 'reason', error)}.")
        links = "".join(f'<a href="/use?{urlencode({"project": name})}">{html.escape(name)}</a>' for name in projects)
        body = f'<nav>{links}</nav>' if projects else "<p>No project to see on this server.</p>"
        body += f'<p>On {html.escape(state.server)} · <a href="/connect?server=" style="color:#d9b25f">another server</a></p>'
        return self.answer(200, page("Which project", body), "text/html; charset=utf-8")

    def refused(self, said: str):
        """AYON refused the credentials: said on the page, with what to do, rather than logging in again and again."""
        state = self.state
        print(f"{state.server} refused the credentials (401: {said}).", flush=True)
        try:
            detail = json.loads(said).get("detail", said)
        except ValueError:
            detail = said
        if state.api_key:
            state.api_key = state.given_key if state.api_key != state.given_key else None
            return self.ask_server(f"{state.server} refused this API key: {detail}", wants_key=True)
        state.token = None
        if "IP mismatch" in detail:
            # AYON ties a session to the address it was made from; a network with several ways out breaks that.
            return self.ask_server(
                "AYON tied your session to the address your browser reaches it from, and this computer's own requests "
                "reach it from another one (your network has several ways out). Log in again to try your luck, or use "
                "the key of a service user that can read the project, which is tied to no address.",
                wants_key=True,
            )
        return self.ask_server(f"{state.server} refused the session it handed back: {detail}", wants_key=True)

    def read_projects(self) -> list[str]:
        """The projects the user can see, the active ones; a server that does not tell which are active, all of them."""
        for fields in ("name active", "name"):
            query = json.dumps({"query": f"{{ projects {{ edges {{ node {{ {fields} }} }} }} }}"}).encode()
            request = urllib.request.Request(self.state.server + GRAPHQL, data=query, method="POST")
            request.add_header("Content-Type", "application/json")
            self.state.sign(request)
            with urllib.request.urlopen(request, timeout=30) as answer:
                told = json.loads(answer.read())
            if told.get("data"):
                return sorted(edge["node"]["name"] for edge in told["data"]["projects"]["edges"] if edge["node"].get("active", True))
        raise ValueError((told.get("errors") or [{}])[0].get("message", "no projects told"))

    def use(self, project: str):
        if project:
            self.state.project = project
            self.state.remember()
        return self.go_to("/")

    def do_POST(self):
        if self.path == "/connect":
            form = self.rfile.read(int(self.headers.get("Content-Length", 0))).decode("utf-8", "replace")
            return self.connect({name: values[0] for name, values in parse_qs(form).items()})
        if self.path != GRAPHQL:
            return self.answer(403, READ_ONLY, "text/plain")
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        try:
            graphql = json.loads(body).get("query", "")
        except ValueError:
            return self.answer(400, b"Not a GraphQL request.", "text/plain")
        # Queries only: a mutation would write.
        if graphql.lstrip().startswith("mutation") or "mutation " in graphql.split("{", 1)[0]:
            return self.answer(403, READ_ONLY, "text/plain")
        return self.relay("POST", body)

    def do_PUT(self):
        self.answer(403, READ_ONLY, "text/plain")

    do_PATCH = do_DELETE = do_PUT

    def relay(self, method: str, body: bytes | None = None):
        state = self.state
        if not state.server:
            return self.answer(409, b"No server chosen yet.", "text/plain")
        request = urllib.request.Request(state.server + self.path, data=body, method=method)
        state.sign(request)
        if body is not None:
            request.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(request, timeout=60) as answer:
                return self.answer(answer.status, answer.read(), answer.headers.get("Content-Type", "application/octet-stream"), answer.headers)
        except urllib.error.HTTPError as error:
            # A session refused has run out: the next load of the page logs in again.
            if error.code == 401 and not state.api_key:
                state.token = None
            return self.answer(error.code, error.read(), error.headers.get("Content-Type", "text/plain"))
        except urllib.error.URLError as error:
            return self.answer(502, f"The AYON server did not answer: {error.reason}".encode(), "text/plain")

    def go_to(self, url: str):
        self.send_response(302)
        self.send_header("Location", url)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def answer(self, status: int, body: bytes, kind: str, headers=None):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        for name in KEPT:
            if headers is not None and headers.get(name):
                self.send_header(name, headers[name])
        self.end_headers()
        self.wfile.write(body)

    def end_headers(self):
        # The page is checked again at each load: after --build, the new one is shown, never a stale copy.
        if not self.path.startswith(API) and self.path != GRAPHQL:
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, format, *args):
        # Quiet, but for what went wrong; with --verbose, every request, any session in it hidden.
        if VERBOSE or (args and str(args[1]).startswith(("4", "5"))):
            line = format % args
            for name in ("token", "access_token"):
                line = __import__("re").sub(rf"({name}=)[^&\s\"]+", r"\1•••", line)
            print(f"{self.address_string()} {line}", flush=True)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--server", help="the AYON server, as https://ayon.example.com; asked on the page otherwise")
    parser.add_argument("--project", help="the project whose globe to show; offered on the page otherwise")
    parser.add_argument("--api-key", default=os.environ.get("AYON_API_KEY"), help="a service user's key, instead of logging in; defaults to $AYON_API_KEY")
    parser.add_argument("--port", type=int, default=5180)
    parser.add_argument("--build", action="store_true", help="build the page first, as after changing it")
    parser.add_argument("--no-browser", action="store_true", help="do not open the page")
    parser.add_argument("--verbose", action="store_true", help="tell every request in the terminal, sessions hidden")
    args = parser.parse_args()
    global VERBOSE
    VERBOSE = args.verbose
    if args.build or not (DIST / "index.html").exists():
        subprocess.run("npm run build", cwd=FRONTEND, shell=True, check=True)

    server = args.server.rstrip("/") if args.server else None
    state = State(server, args.project, args.api_key, args.port)
    # Only this computer may use the relay: it holds the credentials.
    relay = ThreadingHTTPServer(("127.0.0.1", args.port), partial(Relay, state=state))
    url = f"http://localhost:{args.port}/"
    print(f"Snow Globe viewer, read-only: {url}  (Ctrl+C to stop)")
    if not args.no_browser:
        webbrowser.open(url)
    try:
        relay.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
