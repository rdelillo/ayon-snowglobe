# Village — your AYON studio as a living valley

An AYON addon that adds a **Village** tab to the dashboard.

The studio is a valley, in 3D: one map of forest where each project is a village by a winding
river. Its church stands in the middle of a plaza with the warehouse, the open-air review, the
pile of the day and the campfire. Streets wind out from the plaza, branch, end in dead ends and
open on small squares. Each department (a task type the project is set up with) has a workshop
on its own lot, edged and flagged in its AYON colour; the workshops stand in quarters: those
working on assets to the north, on shots to the south, the others to the east, each quarter in
the project's order. Every published version is a present: you watch it leave its workshop and
reach the pile, live. Click a village to dive into it: it is the same from afar as from close.

| In AYON | In the village |
| --- | --- |
| A version is published | The workshop throws sparks, and its present, wrapped in the department's colour, reaches the pile on the plaza: rolled on a cart that drives itself, floated down a canal on a raft or sliding down a zipline from the roof, always the same way for a given workshop |
| ...made from the work of other departments (AYON links) | First, a sack in the colour of each of them is wheeled from the warehouse to the workshop: the production line |
| ...from an ingest task | The present comes down under a parachute |
| ...from the render farm | A golden present flies in from the mill under a drone |
| The pile reaches 55 presents | It rides a conveyor belt into the warehouse as a parcel, a cartload, and starts again |
| A version is delivered | A present leaves the warehouse for the bridge, and the canoe takes it down the river |
| A version is sent back | A red present goes from the warehouse back to its department |
| A department published 5, then 15 versions today | Its workshop grows, onto a second, then a third lot; one that published nothing is smaller |
| A workfile was saved in the last half hour | A green light on the workshop's sign, and its door glows; pointed at, it says how many work there, in which application (Maya, Nuke, Houdini...) |
| A version is in a review session | The open-air screen shows it: its thumbnail, or its name on its department's colour |
| Someone comments or changes a status in a review session | The projector shines and the review's plate says "live" for ten minutes |
| An artist published in the last four hours | They stand in front of that workshop, or at the review while their latest version is in review |
| A department published in the last hour | Its chimney smokes |

Entering a village replays the day so far in at most 45 seconds, as a timelapse: the plaque shows the
hour being replayed and counts what was published by then, as do the signs of the workshops, and
the light is that hour's. A stretch without a publish is cut to five minutes. The news tells the moments
of the day as the clock passes them: its first present, the first of each department, the 100th. When the
last present is in, a red present goes back to each workshop that had some sent back, and the
canoe leaves with the day's deliveries. Then the village goes live. The "Replay" menu shows the day
again, or the last 24 hours, or the last 7 days, each replayed whole. Each browser remembers, for the day, how many presents each village held in all
when you left it: the valley shows it, and coming back the same day replays only what was
published since. Night falls with the real time of day, lanterns and garlands light up, and the wind
blows through the trees and turns the mill.
A click on a counter of the score lists what it counts.
A choice in the plaque narrows the view to one folder. Sound is off until you turn it on, and so
is the snow, which turns the valley into a winter village.

Click a building to read its ledger: the presents it sent today, latest first. The camera comes
a little closer to it. Point at a workshop to light up its buildings and see, as golden arcs over
the roofs, the workshops whose work it used today. Click a present rolling on its cart to follow it.

The village keeps the screen calm: the signs only name the workshops, a red bubble counts what was
sent back, a green light shows someone at work (a workfile saved in the last half hour). The
**Info** tool shows each workshop's count, coloured from grey to red. Busy workshops take a larger
parcel, built behind scaffolding. During a replay, a bar in the bottom left corner shows where it
is in the day, with a mark for each present in its colour: drag it to go back or forth, hold it to
pause, run it two or four times faster, or skip to the end; over several days, each midnight is marked on it. A workshop that grows onto a new lot
while you watch is announced. In October and November the forests turn red and gold; in December a lit Christmas tree stands on the plaza. At the end of a replay, a
card sums up the day and names the busiest land (never a person). **Photo** saves a picture of
the view. Keys: 1, 2 and 3 go to the lands, R replays, the space bar shows the whole village,
Escape closes the ledger or goes back to the valley.
Point at a present in a ledger to light up its workshop; tabs sort a ledger into what is in review, sent back or
delivered. A comment on a version in review rises as a speech bubble over the review's screen. The **?** tool (or
the ? key) opens a card that says what is what. With the sound on, each land has its own
ambience, heard as the camera comes to it. Left untouched for three minutes, the view turns slowly.
A few secrets are hidden in the village, for who looks closely. The church holds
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
- In a village: 1 small request a minute for the 200 workfiles saved last (who works where), and
  1 small image for each version shown on the review screen, once.
- Replaying the last day or week: the same request as for the day, with an earlier start.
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
              people    the artists                    harbour    the canoe
              trimmings campfire, smoke, flags            growth     workshops that grow onto more lots
              transports zipline, drone, conveyor belt    screen     the open-air review's projection
              eggs      a few secrets
  art/      the 3D models of a free pack, and the figures it lacks (people, presents, a warehouse, the review, a belt, a canoe)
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
