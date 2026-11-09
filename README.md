# Village — your AYON studio as a living valley

An AYON addon that adds a **Village** tab to the dashboard.

The studio is a valley, in 3D: one map of forest where each project is a trappers' village by
a winding river. Its church stands in the middle of a small plaza, and each department (a task
type the project is set up with) has a building along the main street, flying a flag of its
AYON colour. Every published version is a present: you watch it leave its building and travel
the road to the church, live. Click a village to dive into it: it is the same from afar as
from close.

| In AYON | In the village |
| --- | --- |
| A version is published | The workshop throws sparks, and a helper carries a present, wrapped in the department's colour, along the road to the church, where the day's presents pile up |
| ...made from the work of other departments (AYON links) | First, a helper brings a sack in the colour of each of them: the production line |
| ...from an ingest task | The present comes down under a parachute |
| ...from the render farm | A golden present comes in from the mill, by the wheat fields |
| A version is delivered | A present goes down the lane to the bridge, and a helper rows it down the river in the canoe |
| A version is sent back | A red present travels the road back to its department |
| Someone comments or changes a status in a review session | The plate of the review tent says "live" for ten minutes |
| An artist published in the last four hours | Their trapper stands in front of that department |
| A department published in the last hour | Its chimney smokes |

Entering a village replays the day so far in thirty seconds, as a timelapse: the plaque shows the
hour being replayed and counts what was published by then, as do the signs of the workshops, and
the light is that hour's. A stretch of more than a quarter of an hour without a publish is skipped. The news tells the moments
of the day as the clock passes them: its first present, the first of each department, the 100th. When the
last present is in, a red present goes back to each workshop that had some sent back, and the
canoe leaves with the day's deliveries. Then the village goes live, and "Replay the day" shows it
all again. The pile by the church holds 55 presents: full, it becomes a parcel, a cartload, and
starts again. Each browser remembers, for the day, how many presents each village held in all
when you left it: the valley shows it, and coming back the same day replays only what was
published since. Night falls with the real time of day, lanterns and garlands light up, and the wind
blows through the trees and turns the mill.
In the plaque, a bar for each hour gives the shape of the day; a click on one lists its presents.
A click on a counter of the score lists what it counts.
A choice in the plaque narrows the view to one folder. Sound is off until you turn it on, and so
is the snow, which turns the valley into a winter village.

Click a building to read its ledger: the presents it sent today, latest first. The church holds
them all. Pick a present to open it in AYON or to comment on it, as yourself: AYON refuses what
you may not do.

## What it costs the server

Nothing runs on the server: no service, no background task, no database. The page reads AYON
with the connected user's own session, so everyone sees only the projects they may access.

- Opening the page: 1 request for all the projects and their task types, and the 3D models
  in one file of 5.5 MB.
  Over HTTPS (or on localhost) the page keeps that file in the browser and asks for it again
  only when the addon is updated; over plain HTTP the browser fetches it again on most visits.
- Entering a village: 3 requests, 4 when publishes are linked through their workfiles.
- Live: two or three small requests per batch of publishes, at most every two seconds per open tab.
- When AYON does not answer: one request every five seconds per open tab, until it does.
- Over the valley: nothing. Each version created in the studio shows over its village from the live
  events AYON already sends, without any request.
- Reading a ledger: nothing. Sending a comment: 1 request.

A village shows at most the 1000 latest publishes of the day.

## Settings

In AYON, under Studio settings > Village (they can be overridden per project):

| Setting | Default | Meaning |
| --- | --- | --- |
| Ingest task types | `Edit` | Versions published from these task types arrive by parachute |
| Delivered statuses | `Delivered` | Versions set to these statuses leave by canoe |
| Sent back statuses | `Retake`, `Changes requested`, `Rejected` | Versions set to these statuses go back to their department |
| Render farm machines | empty | A regular expression matching the farm's machine names, e.g. `^render` |

Statuses are matched by name: use the names of your own projects. A farm publish is recognised
by the machine it was published from (the version's `machine` attribute).

## Build and install

Requires Python 3.9+ and Node 22.12+.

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
  scene/    the display, with three.js:
              world     the camera, the light, the names over the map
              ground    the hexagons, the trees        sky        wind, clouds, lamps, snow
              valley    all the villages, built once   village    one village come to life: the game
              life      what happens to a present      pile       the day's presents and their cartloads
              people    artists and helpers            harbour    the canoe
              trimmings campfire, smoke, flags
  art/      the 3D models of a free pack, and the few figures it lacks (people, presents, lanterns, a canoe)
  hud/      the plaque with the day's score, the signs, the news, the ledger, the tools
  sound.ts  the sounds, synthesised by the browser
tools/simulate.py               a fake studio to develop against
tools/pack_kit.py               packs the 3D models into one file
```

The 3D models are the [KayKit Medieval Hexagon Pack](https://kaylousberg.itch.io/kaykit-medieval-hexagon)
by Kay Lousberg (CC0). `tools/pack_kit.py` packs the ones the game uses into a single file,
`frontend/src/art/kit.glb`. To change the look, pack other models under the same names; the
header of `frontend/src/art/kit.ts` states the rules they must follow.

## Develop

Against a local [ayon-docker](https://github.com/ynput/ayon-docker) server, with a service
user's key in `.env` (`AYON_SERVER_URL`, `AYON_API_KEY`). The simulator needs
[uv](https://docs.astral.sh/uv/), which fetches Python 3.10+ and its dependencies by itself:

```sh
python create_package.py --install-dir ../ayon-docker/addons   # restart the server if server/ changed
uv run --env-file .env tools/simulate.py seed                  # fake users and projects
uv run --env-file .env tools/simulate.py run                   # fake artists publishing
uv run --env-file .env tools/simulate.py clean                 # delete the fake users and projects
cd frontend && npm test                                        # the unit tests
```

The simulator refuses to run on a server that is not local. Its `seed` command also sets the
addon's studio settings to match the fake pipeline.

## License

Apache 2.0
