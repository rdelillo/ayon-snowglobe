# Snow Globe

**Your AYON project as a living 3D snow globe.** An [AYON](https://ayon.ynput.io) addon that adds a
*Snow Globe* tab to every project: each department is a workshop, each published version a wrapped
box you watch travel through the snow, live.

![A project seen as a snow globe](docs/images/hero-globe.jpg)

| Live, by day | By night | A workshop's ledger |
| --- | --- | --- |
| ![Boxes on their way, the review screen, the news](docs/images/live.jpg) | ![Lanterns and lit windows at night](docs/images/night.jpg) | ![The ledger of the Animation workshop](docs/images/ledger.jpg) |

Nothing runs on the server: the page reads AYON with the connected user's own session, so everyone
sees only what they may access. See [what it costs](docs/footprint.md).

## What you see

| In AYON | In the snow globe |
| --- | --- |
| A task type of the project | A **workshop**, on its own lot, flagged in the task type's colour |
| A version is published | Its workshop throws sparks and a box leaves for the pile on the plaza: by cart, by raft down a canal or down a zipline |
| ...made from other departments' work (links) | First, a sack in each of their colours is wheeled from the warehouse to the workshop |
| ...from an ingest task type | The box comes down under a parachute at **Ingest** |
| ...from a render farm machine | A golden box flies in from the **Farm** under a drone |
| A version is set to a delivered status | A box leaves the **Warehouse** for **Deliveries**, and the canoe takes it down the river |
| A version is set to a sent back status | A red box goes back to its workshop |
| A version is in a review session | The open-air **Review** screen shows its picture |
| A workfile was saved in the last half hour | A green light on the workshop's sign; its ledger says who is there, in which application |
| A workshop reaches 25, then 200 versions | It grows onto a second, then a third lot |
| The real time and date | Day and night, rain, autumn colours, a Christmas tree in December |

The **Studio**, in the middle of the plaza, sums up the project. Click any building to open its
ledger: figures, a chart, and its versions, each of which opens in AYON. The folders picked in AYON's
own hierarchy, beside the tab, narrow the globe to them. Opening the tab replays the day so far as a
timelapse; the bar of time can also replay the last day, the last week, or the project since its start.

| Key | Does |
| --- | --- |
| `R` / `←` `→` | Replay the span shown / move along the replay |
| `Space` | Show the whole snow globe |
| `I` `N` `S` | Activity layer, news, snowfall |
| `L` | Light: the hour's, held to day, or held to night |
| `C` | Cinematic mode, for a screen on a wall |
| `F` | Frames per second and quality step |
| `Tab` `Enter` `Esc` | Go from sign to sign, open a ledger, close it |

## Quick start

Requirements: AYON server 1.17+, Node 22.12+ (24 is what CI runs, see `.nvmrc`), Python 3.9+.

### Install into AYON

```sh
cd frontend && npm ci && cd ..
python create_package.py
```

Upload `package/snowglobe-<version>.zip` in AYON (Studio settings > Bundles > Install addons), add
`snowglobe` to your bundle, and open a project's **Snow Globe** tab.

### Watch any server, read-only, with nothing installed on it

```sh
cd frontend && npm ci && cd ..
python viewer.py            # builds the page on its first run
```

`viewer.py` (Python's standard library only) serves the page on http://localhost:5180 and relays
its *read* requests to the AYON server you name; you log in on AYON's own page. Details and options:
[docs/viewer.md](docs/viewer.md).

### Develop against a local AYON, with a fake studio

With [ayon-docker](https://github.com/ynput/ayon-docker) checked out beside this repository and
[uv](https://docs.astral.sh/uv/) installed (it fetches Python 3.10+ and the simulator's one dependency):

```sh
cp .env.example .env                                           # then set a service user's key in it
python create_package.py --install-dir ../ayon-docker/addons   # build and install; restart the server if server/ changed
uv run --env-file .env tools/simulate.py seed                  # fake users and projects, and the addon's settings
uv run --env-file .env tools/simulate.py run                   # fake artists publishing, until Ctrl+C
uv run --env-file .env tools/simulate.py clean                 # delete what seed created
```

The simulator refuses to run against a server that is not local.

## Settings

In AYON, under Studio settings > Snow Globe (each can be overridden per project):

| Setting | Default | Meaning |
| --- | --- | --- |
| Ingest task types | `Edit` | Versions published from these task types arrive by parachute |
| Delivered statuses | `Delivered` | Versions set to these statuses leave by canoe |
| Sent back statuses | `Retake`, `Changes requested`, `Rejected` | Versions set to these statuses go back to their workshop |
| Render farm machines | empty | A regular expression matching the farm's machine names, e.g. `^render` |

Statuses are matched by name: use the names of your own projects. A farm publish is recognised by
the machine it was published from (the version's `machine` attribute).

To try a quality on any machine, add `?quality=low|medium|high|plain|none` to the page's address, or
`localStorage.setItem('snowglobe-quality', 'low')`.

## How the code is laid out

Data flows one way: AYON, then the model, then the display.

```
package.py, create_package.py   the addon's identity, and its packaging
server/                         declares the project tab and the settings: nothing else runs on the server
viewer.py                       the standalone read-only viewer
frontend/src/
  main.ts     the page's entry
  ayon/       reads AYON: session, queries, live events, keeping a snow globe up to date
  model/      the rules, with no drawing and no network: fully unit-tested
  scene/      the display, with three.js: world (the stage), site (built once), snowglobe (the game),
              and one file per thing drawn
  hud/        the HTML over the picture: tools, bar of time, signs, news, ledger
  art/        the 3D models (kit.glb, rodin/*.glb) and the figures made in code
  memory.ts   what the browser remembers
tools/        simulate.py (a fake studio), pack_kit.py and slim_rodin.py (the models' pipeline)
docs/         the footprint, the viewer, the pictures of this page
```

[AGENTS.md](AGENTS.md) has the detailed map, the conventions and the invariants, for people and for
coding agents alike.

## Test

```sh
cd frontend
npm run typecheck   # TypeScript, strict
npm test            # the unit tests of model/ and ayon/ (vitest)
```

CI runs both, then builds the package. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Credits and licence

Snow Globe is released under the [Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for third parties:

- [three.js](https://threejs.org) (MIT), bundled in the built page.
- [KayKit Medieval Hexagon Pack](https://kaylousberg.itch.io/kaykit-medieval-hexagon) by Kay Lousberg
  (CC0): the ground, trees and props packed in `frontend/src/art/kit.glb`.
- The workshops, the buildings of the plaza and some props and trees (`frontend/src/art/rodin/`) were
  generated for this project with [Hyper3D Rodin](https://hyper3d.ai).

Snow Globe is an independent addon, not affiliated with Ynput.
