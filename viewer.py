"""Watch the snow globe of any AYON server from here, read-only: `python viewer.py --server <url> --project <name>`.

A small local server, with nothing but Python's own library: it serves the addon's page, and passes its requests on
to the AYON server with your credentials, which never reach the page. Only reading goes through: GraphQL queries and
GET requests. Nothing needs to be installed on the AYON server.

By default you log in through the browser, as with the AYON launcher: the server's own login page opens, SSO included,
and AYON hands the session back to this relay, which keeps it in memory only. For a screen left on its own, use the
key of a service user that can only read the project instead: --api-key, or the AYON_API_KEY environment variable.

The page follows the server by asking it every so often (no live events through this relay): a light question for
new versions every 15 s, and the whole day every 2 minutes.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import urllib.error
import urllib.request
from urllib.parse import parse_qs, urlencode, urlparse
import webbrowser
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).parent
FRONTEND = ROOT / "frontend"
DIST = FRONTEND / "dist"
# What the page may read through the relay: AYON's GraphQL, and its REST API by GET.
GRAPHQL, API = "/graphql", "/api/"
# Headers of an answer that are passed back to the page as they are.
KEPT = ("Content-Type", "Content-Length", "Cache-Control", "ETag", "Last-Modified")


class Credentials:
    """How the relay speaks to AYON: with a service user's API key, or with the session the browser login handed back."""

    def __init__(self, api_key: str | None):
        self.api_key, self.token = api_key, None

    @property
    def has_any(self) -> bool:
        return bool(self.api_key or self.token)

    def sign(self, request: urllib.request.Request) -> None:
        if self.api_key:
            request.add_header("x-api-key", self.api_key)
        elif self.token:
            request.add_header("Authorization", f"Bearer {self.token}")


class Relay(SimpleHTTPRequestHandler):
    """The addon's page, its settings for this session, and AYON's answers to what it may read."""

    def __init__(self, *args, server_url: str, credentials: Credentials, project: str, login_url: str, **kwargs):
        self.server_url, self.credentials, self.project, self.login_url = server_url, credentials, project, login_url
        super().__init__(*args, directory=str(DIST), **kwargs)

    def do_GET(self):
        # Back from AYON's login page: the session comes as ?token=, kept here only, and the address is cleaned of it.
        token = parse_qs(urlparse(self.path).query).get("token")
        if token and not self.credentials.api_key:
            self.credentials.token = token[0]
            return self.go_to("/")
        # Not logged in yet, or the session ran out: to AYON's login page first.
        if not self.credentials.has_any and urlparse(self.path).path in ("/", "/index.html"):
            return self.go_to(self.login_url)
        if self.path.split("?")[0].endswith("/viewer.json"):
            return self.answer(200, json.dumps({"projectName": self.project, "server": self.server_url}).encode(), "application/json")
        if self.path.startswith(API):
            return self.relay("GET")
        return super().do_GET()

    def do_POST(self):
        if self.path != GRAPHQL:
            return self.answer(403, b"This viewer only reads.", "text/plain")
        body = self.rfile.read(int(self.headers.get("Content-Length", 0)))
        try:
            graphql = json.loads(body).get("query", "")
        except ValueError:
            return self.answer(400, b"Not a GraphQL request.", "text/plain")
        # Queries only: a mutation would write.
        if graphql.lstrip().startswith("mutation") or "mutation " in graphql.split("{", 1)[0]:
            return self.answer(403, b"This viewer only reads.", "text/plain")
        return self.relay("POST", body)

    def do_PUT(self):
        self.answer(403, b"This viewer only reads.", "text/plain")

    do_PATCH = do_DELETE = do_PUT

    def relay(self, method: str, body: bytes | None = None):
        request = urllib.request.Request(self.server_url + self.path, data=body, method=method)
        self.credentials.sign(request)
        if body is not None:
            request.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(request, timeout=60) as answer:
                return self.answer(answer.status, answer.read(), answer.headers.get("Content-Type", "application/octet-stream"), answer.headers)
        except urllib.error.HTTPError as error:
            # A session refused has run out: the next load of the page logs in again.
            if error.code == 401 and not self.credentials.api_key:
                self.credentials.token = None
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
        for name in KEPT[2:]:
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
        # Quiet, but for what went wrong.
        if args and str(args[1]).startswith(("4", "5")):
            super().log_message(format, *args)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--server", required=True, help="the AYON server, as https://ayon.example.com")
    parser.add_argument("--project", required=True, help="the project whose globe to show")
    parser.add_argument("--api-key", default=os.environ.get("AYON_API_KEY"), help="a service user's key, instead of logging in; defaults to $AYON_API_KEY")
    parser.add_argument("--port", type=int, default=5180)
    parser.add_argument("--build", action="store_true", help="build the page first, as after changing it")
    parser.add_argument("--no-browser", action="store_true", help="do not open the page")
    args = parser.parse_args()
    if args.build or not (DIST / "index.html").exists():
        subprocess.run("npm run build", cwd=FRONTEND, shell=True, check=True)

    server_url = args.server.rstrip("/")
    # AYON's login page sends the browser back here with the session, as it does for the launcher (AYON 1.3.2 and up).
    login_url = f"{server_url}/?{urlencode({'auth_redirect': f'http://localhost:{args.port}/'})}"
    handler = partial(Relay, server_url=server_url, credentials=Credentials(args.api_key), project=args.project, login_url=login_url)
    # Only this computer may use the relay: it holds the credentials.
    server = ThreadingHTTPServer(("127.0.0.1", args.port), handler)
    url = f"http://localhost:{args.port}/"
    how = "with the API key" if args.api_key else "after logging in on AYON's page"
    print(f"Snow Globe of {args.project} on {args.server}, read-only, {how}: {url}  (Ctrl+C to stop)")
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
