# Village — your AYON studio as a living valley

An AYON addon that adds a **Village** tab to the dashboard.

The studio is a valley. Each project is a trappers' village by a river. Each department
(task type) is a cabin around the church, roofed in its AYON colour. Every published version
is a crate, and you watch it travel, live.

| In AYON | In the village |
| --- | --- |
| A version is published | A crate rides the zipline from its department to the church |
| ...from an ingest task | The crate comes down under a parachute |
| ...from the render farm | A golden crate is carried in from the wheat field |
| A version is delivered | A crate goes to the pier and the boat sails away |
| A version is sent back | A red crate rides the zipline back up to its department |
| Someone comments or changes a status in a review session | The review tent lights up |
| An artist published in the last four hours | Their trapper stands by the door of that department |
| A department published in the last hour | Its chimney smokes |

Entering a village replays the day so far in fifteen seconds, then goes live. The light follows
the real time of day. A choice in the plaque narrows the view to one folder. Sound is off until
you turn it on.

## What it costs the server

Nothing runs on the server: no service, no background task, no database. The page reads AYON
with the connected user's own session, so everyone sees only the projects they may access.

- Opening the valley: 1 request.
- Entering a village: 3 requests.
- Live: one small request per batch of publishes, at most every two seconds per open tab.

## Settings

In AYON, under Studio settings > Village (they can be overridden per project):

| Setting | Default | Meaning |
| --- | --- | --- |
| Ingest task types | `Edit` | Versions published from these task types arrive by parachute |
| Delivered statuses | `Delivered` | Versions set to these statuses leave by boat |
| Sent back statuses | `Retake`, `Changes requested`, `Rejected` | Versions set to these statuses go back to their department |
| Render farm machines | empty | A regular expression matching the farm's machine names, e.g. `^render` |

Statuses are matched by name: use the names of your own projects. A farm publish is recognised
by the machine it was published from (the version's `machine` attribute).

## Build and install

Requires Python 3.9+ and Node 20+.

```sh
cd frontend && npm install && cd ..
python create_package.py
```

Upload `package/village-<version>.zip` in AYON (Settings > Bundles > Install addons), add
`village` to your bundle, and open Dashboard > Village.

## How the code is laid out

Data flows one way: AYON, then the model, then the display.

```
package.py, create_package.py   addon packaging
server/                         declares the dashboard tab and the settings
frontend/src/
  ayon/     reads AYON: session, queries, live events, keeping a village up to date
  model/    the rules, with no drawing and no network: fully unit-tested
  scene/    the display, with Phaser: valley, village, crates, villagers
  art/      every picture, drawn by code and registered as a texture
  hud/      the plaque, the night, the sound
tools/simulate.py               a fake studio to develop against
```

To use real illustrations, load images under the texture names listed in
`frontend/src/art/textures.ts`; its header states the rules they must follow.

## Develop

Against a local [ayon-docker](https://github.com/ynput/ayon-docker) server, with a service
user's key in `.env` (`AYON_SERVER_URL`, `AYON_API_KEY`):

```sh
python create_package.py --install-dir ../ayon-docker/addons   # restart the server if server/ changed
uv run --env-file .env tools/simulate.py seed                  # fake users and projects
uv run --env-file .env tools/simulate.py run                   # fake artists publishing
cd frontend && npm test                                        # the unit tests
```

The simulator refuses to run on a server that is not local. Its `seed` command also sets the
addon's studio settings to match the fake pipeline.

## License

Apache 2.0
