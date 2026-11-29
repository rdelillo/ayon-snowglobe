# AGENTS.md

Guide for coding agents (and people) working on Snow Globe, an [AYON](https://ayon.ynput.io) addon
(technical name `snowglobe`) that shows a project as a living 3D snow globe. The pitch and the
user-facing tour are in [README.md](README.md); this file is what you need to change the code safely.

## Commands

All verified on Node 24 and Python 3.9, from a fresh clone.

| What | Where | Command |
| --- | --- | --- |
| Install dependencies | `frontend/` | `npm ci` |
| Typecheck | `frontend/` | `npm run typecheck` (same as `npx tsc --noEmit -p .`) |
| Unit tests (243) | `frontend/` | `npm test` |
| Build the page only | `frontend/` | `npm run build` (typecheck, then vite, into `frontend/dist`) |
| Build the addon zip | repo root | `python create_package.py` (writes `package/snowglobe-<version>.zip`) |
| Build and install into a local AYON | repo root | `python create_package.py --install-dir ../ayon-docker/addons` |
| Restart the local AYON (only if `server/` changed) | `../ayon-docker` | `docker compose restart server` |
| Fake studio | repo root | `uv run --env-file .env tools/simulate.py seed` then `run`; `clean` to undo |
| Standalone viewer | repo root | `python viewer.py` |
| Python syntax check | repo root | `python -m compileall -q server tools viewer.py create_package.py package.py` |

A change is done when typecheck is clean, the tests pass and `python create_package.py` builds.

There is no useful `vite dev` loop: the page needs a session, which AYON posts to its iframe (or
`viewer.py` serves). To see a change, build and install, then reload
`http://localhost:5000/projects/<project>/addon/snowglobe`. Front-end-only changes need no server restart.

## Layout

Data flows one way: `ayon/` reads AYON, `model/` decides, `scene/` and `hud/` show.

```
package.py              name, title, version, minimum AYON server version
create_package.py       builds frontend/dist and zips server/ + dist + package.py + LICENSE + NOTICE
server/                 __init__.py: the project tab (scope "project", AYON's hierarchy beside it); settings.py: the 4 settings
viewer.py               standalone read-only relay viewer, standard library only
tools/simulate.py       fake studio for a LOCAL server (uv script; ayon-python-api)
tools/pack_kit.py       packs the KayKit models into frontend/src/art/kit.glb
tools/slim_rodin.py     slims every new frontend/src/art/rodin/*.glb; no dependency
frontend/index.html     the page's skeleton: #game, #loading, #tools, #feed, #ledger
frontend/src/
  main.ts               entry: session, models, site, life
  memory.ts             localStorage, wrapped: a browser may refuse
  ayon/   session.ts    the session AYON posts to the iframe; the folders picked in its hierarchy
          api.ts        every request to AYON (GraphQL and REST), as the connected user
          live.ts       the websocket of live events, with retries
          follow.ts     keeps a SnowGlobe up to date: live events, or polling under viewer.py
  model/                pure rules, no three.js, no DOM, no network; each has its .test.ts
          snowglobe.ts  SnowGlobe, Publish, Department: the data everything else reads
          layout.ts     where everything stands, on a hexagon map, from the project's name (deterministic)
          rules.ts      the addon's settings applied: arrival (cart, parachute, farm) and fate (delivered, sent back)
          time.ts span.ts light.ts weather.ts season.ts   the replay, the spans, the light, rain, seasons
          quality.ts    quality tiers and the governor that steps down and up
          quarters.ts growth.ts sessions.ts hosts.ts moments.ts view.ts eggs.ts
  scene/                three.js
          world.ts      the stage: renderer, camera, light, labels, picking, quality steps, the F plate
          site.ts       a project's site, built once: ground, plaza, Studio, workshops, dome
          snowglobe.ts  the game (class SnowGlobeLife): reads AYON, replays, goes live, drives scene and HUD
          life.ts pile.ts harbour.ts transports.ts canals.ts   what happens to a box
          people.ts screen.ts pictures.ts growth.ts            artists, the review screen, pictures, lots
          ground.ts details.ts lands.ts sky.ts trimmings.ts globe.ts   the scenery
          lens.ts       depth of field and the film look
          director.ts   the cinematic mode
          eggs.ts stillness.ts
  hud/                  plain DOM and CSS over the canvas, no framework
          hud.ts hud.css      tools (top right), bar of time (bottom), layers, light, cinematic
          ledger.ts ledger.css  a building's card
          feed.ts feed.css    the news
          sign.ts keys.ts     the workshops' signs; key helpers
  art/    kit.ts        loads kit.glb, hands out copies of models by name, snow caps, crowds (instancing)
          rodin.ts      the Rodin pieces, sized and named to replace the pack's models
          figures.ts    figures made in code (people, boxes, lanterns) and shared materials
          kit.glb, rodin/*.glb   binary assets
docs/                   footprint.md, viewer.md, images/
```

## Vocabulary

Use these words, in code and in the interface.

| Word | Means |
| --- | --- |
| snow globe | A project as shown. In code `SnowGlobe` (data), `SnowGlobeLife` (the game), `Site` (what is built) |
| Studio | The central building of the plaza: the project's summary. In code the plan's `studio` hexagon. **Never call it a church**, anywhere. Its 3D piece is named `chapel` (the model's shape), which is fine for the asset only |
| workshop | A department: one task type of the project |
| Warehouse, Review, Ingest, Farm, Deliveries | The other places that open a ledger |
| publish / version | A published AYON version: a box |
| ledger | The card that opens on a click on a building |
| span | The stretch of time shown: `live`, `day`, `week`, `all` |
| land / quarter | The three groups of workshops: `assets`, `shots`, `others` |

## Conventions

- **Less is more.** Minimal stack: three.js is the only runtime dependency. No framework, no state
  library, no CSS tooling, no linter config. Do not add a dependency or an abstraction without need.
- TypeScript strict, `noUnusedLocals`, `noUnusedParameters`. No semicolons, single quotes, long lines are fine.
- Comments are plain English sentences that say *why* and *what it looks like*, on nearly every
  constant and function. Numbers live in named constants with a `/** */` that gives their unit.
- `model/` stays pure and tested: a rule goes there with its test, not into `scene/`.
- Tests sit beside their file as `*.test.ts` (vitest). The 3D and the HUD are checked by eye in a browser.
- UI text is **English**, always, whatever language the conversation is in.
- HUD look: dark warm glass, pale text, thin lines; brass `#d9b25f` (`--accent`) only for what is on,
  orange `#e8641c` only for what is live, brick red for what is sent back. The variables are at the
  top of `frontend/src/hud/hud.css`. No native AYON components: it looks like a game.
- Python: standard library only in `viewer.py`, `create_package.py` and `tools/slim_rodin.py`, which must
  run on Python 3.9. `tools/simulate.py` is a uv script (3.10+). `server/` runs inside AYON's own Python.
- Commits: one logical change each, a message that says what changed for the person looking at the globe.

## Invariants and gotchas

- **Line endings**: the working copy is CRLF on Windows (`core.autocrlf`), LF in the repository.
  `.gitattributes` normalises text and marks `.glb` and images binary. Keep a file's line endings when editing it.
- **TypeScript 7 is the native compiler**: there is a `tsc` binary and no JavaScript API. Tools that
  import `typescript` (typescript-eslint, ts-node, some vite plugins) do not work; do not add them.
- **Nothing runs on the server.** `server/` only declares the tab and the settings. Every read is
  made by the page with the user's own session; keep [docs/footprint.md](docs/footprint.md) true when adding a request.
- **Read-only, except comments**: the only write is a comment posted from a ledger. `viewer.py` refuses every write.
- **Folder selection narrows everything**: the folders picked in AYON's hierarchy (posted to the iframe
  as `context.focused.folders`) filter what is shown. Deliveries, like every count and ledger, only
  hold versions under the selected folders.
- **Deterministic layout**: `layoutSnowGlobe` gives the same map for the same project name and task
  types. Do not use `Math.random()` there; the tests pin this.
- **Quality**: `?quality=low|medium|high|plain|none` in the address, or
  `localStorage['snowglobe-quality']`, forces a tier (`plain`: no lens; `none`: the "cannot draw"
  message). `F` shows the plate: frames per second, points per pixel, step. Every step must keep the look.
- **Browser memory**: all keys start with `snowglobe-` (`-seen`, `-quality`, `-light`, `-snowfall`,
  `-layer`, `-news-hidden`, `-cinema`, `-replay-speed`); the model cache is the Cache API store `snowglobe-kit`.
- **Keys**: `R` replay, arrows along a replay, `Space` whole globe, `I` activity, `N` news, `S` snow,
  `L` light, `C` cinematic, `D` showcase, `F` plate, `/` ledger search, `Esc` close. They are the
  globe's while the pointer is over it, never while typing in a field or with Ctrl/Cmd/Alt.
- **Reduced motion and contrast** are honoured (`scene/stillness.ts`, the CSS): what only decorates stops, what tells the work still moves.
- **Assets**: every `frontend/src/art/rodin/*.glb` is shipped (`import.meta.glob`): delete files no
  longer drawn, and run `python tools/slim_rodin.py` on new ones. Models are named in `art/rodin.ts`
  (`PIECES`) and `model/quarters.ts` (`LANDS`).
- **Renaming the addon** touches `package.py`, `create_package.py`, `server/`, the path regex in
  `hud/hud.ts`, `ayon/session.ts` and the `snowglobe-` keys.
- **Secrets**: `.env` is ignored and holds a local service user's key for the simulator. Never
  commit it, print it or put a real value in `.env.example`. The simulator refuses non-local servers.

## Checking a visual change

Build and install, open the tab on a simulated project (`sim_series`, `sim_feature`,
`sim_commercial`) with `tools/simulate.py run` going, and look: by day and by night (`L`), whole
(`Space`) and from close, with a ledger open, at `?quality=low`. Show a picture before integrating
anything that changes the look.
