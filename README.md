# Village — your AYON studio as a living valley

An AYON addon that adds a **Village** tab to the dashboard. The studio is a valley, each
project is a trappers' village, and every published version is a crate travelling through it,
live.

Status: early development. The tab currently lists the projects you can access.

## How it works

The addon runs nothing on the server: no service, no background task, no database.
The page reads AYON with the connected user's own session, so everyone sees only the
projects they are allowed to see.

```
package.py, create_package.py   addon packaging
server/                         declares the dashboard tab
frontend/                       the game (Phaser, TypeScript, Vite)
tools/simulate.py               a fake studio to develop against
```

## Build and install

Requires Python 3.9+ and Node 20+.

```sh
cd frontend && npm install && cd ..
python create_package.py
```

Upload `package/village-<version>.zip` in AYON (Settings > Bundles > Install addons), add
`village` to your bundle, and open Dashboard > Village.

## Develop

Against a local [ayon-docker](https://github.com/ynput/ayon-docker) server, with a service
user's key in `.env` (`AYON_SERVER_URL`, `AYON_API_KEY`):

```sh
python create_package.py --install-dir ../ayon-docker/addons   # then restart the server once
uv run --env-file .env tools/simulate.py seed                  # fake users and projects
uv run --env-file .env tools/simulate.py run                   # fake artists publishing
```

## License

Apache 2.0
