"""Watch the snow globe of any AYON server from here, read-only: `python viewer.py --server <url> --project <name>`.

A small local server, with nothing but Python's own library: it serves the addon's page, and passes its requests on
to the AYON server with an API key, which never reaches the browser. Only reading goes through: GraphQL queries and
GET requests. Nothing needs to be installed on the AYON server.

The key is read from --api-key or, better, from the AYON_API_KEY environment variable. Use the key of a service user
that can only read the project.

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


class Relay(SimpleHTTPRequestHandler):
    """The addon's page, its settings for this session, and AYON's answers to what it may read."""

    def __init__(self, *args, server_url: str, api_key: str, project: str, **kwargs):
        self.server_url, self.api_key, self.project = server_url, api_key, project
        super().__init__(*args, directory=str(DIST), **kwargs)

    def do_GET(self):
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
        request.add_header("x-api-key", self.api_key)
        if body is not None:
            request.add_header("Content-Type", "application/json")
        try:
            with urllib.request.urlopen(request, timeout=60) as answer:
                return self.answer(answer.status, answer.read(), answer.headers.get("Content-Type", "application/octet-stream"), answer.headers)
        except urllib.error.HTTPError as error:
            return self.answer(error.code, error.read(), error.headers.get("Content-Type", "text/plain"))
        except urllib.error.URLError as error:
            return self.answer(502, f"The AYON server did not answer: {error.reason}".encode(), "text/plain")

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
    parser.add_argument("--api-key", default=os.environ.get("AYON_API_KEY"), help="defaults to $AYON_API_KEY")
    parser.add_argument("--port", type=int, default=5180)
    parser.add_argument("--build", action="store_true", help="build the page first, as after changing it")
    parser.add_argument("--no-browser", action="store_true", help="do not open the page")
    args = parser.parse_args()
    if not args.api_key:
        parser.error("an API key is needed: --api-key, or the AYON_API_KEY environment variable")
    if args.build or not (DIST / "index.html").exists():
        subprocess.run("npm run build", cwd=FRONTEND, shell=True, check=True)

    handler = partial(Relay, server_url=args.server.rstrip("/"), api_key=args.api_key, project=args.project)
    # Only this computer may use the relay: it holds the key.
    server = ThreadingHTTPServer(("127.0.0.1", args.port), handler)
    url = f"http://127.0.0.1:{args.port}/"
    print(f"Snow Globe of {args.project} on {args.server}, read-only: {url}  (Ctrl+C to stop)")
    if not args.no_browser:
        webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
