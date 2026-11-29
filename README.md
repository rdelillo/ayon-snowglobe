# Snow Globe

**Your VFX pipeline, as a living snow globe.** An [AYON](https://ayon.ynput.io) addon that turns
every project into a little snowy town where each department is a workshop and each published
version a wrapped box you watch travel through the snow, live.

![A project opening as a snow globe, boxes travelling between its workshops](docs/images/hero.webp)

## Why

For years I couldn't explain my job to my friends. "I work on the VFX pipeline" got polite nods.
What I really do is plumbing: virtual pipes that carry images from one department to the next, so
that a model becomes a rig, then an animation, a render, and one day a shot on a cinema screen. And
somehow, perfectly sane studios pay me to do it.

So I built my friends a snow globe. Now I just turn the screen around: there, the modellers' box
rolling to the riggers. There, a shot on the review screen. There, the canoe taking the day's
deliveries down the river to the client.

Coded with my friend [Claude](https://claude.com/claude-code).

| Live, by day | By night | A workshop's ledger |
| --- | --- | --- |
| ![Boxes on their way, the review screen, the news](docs/images/live.jpg) | ![Lanterns and lit windows at night](docs/images/night.jpg) | ![The ledger of the Animation workshop](docs/images/ledger.jpg) |

## What you see

| In AYON | In the snow globe |
| --- | --- |
| A department (task type) | A **workshop** flagged in its colour, growing as it publishes |
| A version is published | A box leaves the workshop for the plaza: by cart, raft or zipline |
| Ingest, render farm | The box comes down under a parachute, or flies in under a drone |
| A version is in review | It plays on the open-air **Review** screen |
| A version is delivered | The canoe takes it down the river; one sent back goes home in red |
| Someone is working | A green light on the workshop's sign |

The **Studio** in the middle sums up the project; click any building to open its ledger. Opening the
tab replays the day so far as a timelapse, then the globe goes live. Day and night follow the real
clock. `C` turns on the cinematic mode, for a screen on a wall.

## Try it

Requirements: AYON server 1.17+, Node 22.12+, Python 3.9+.

**Install it in AYON**: build the package, upload `package/snowglobe-<version>.zip` in Studio
settings > Bundles > Install addons, add `snowglobe` to your bundle, and open a project's
**Snow Globe** tab.

```sh
cd frontend && npm ci && cd ..
python create_package.py
```

**Or just watch a server, read-only**, with nothing installed on it: `python viewer.py` serves the
page on http://localhost:5180 and you log in on AYON's own page ([details](docs/viewer.md)).

Nothing runs on the server: the page reads AYON with the connected user's own session, so everyone
sees only what they may access ([what it costs](docs/footprint.md)). Statuses and task types are
mapped in the addon's [settings](docs/settings.md), which also lists the keys.

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) sets up a local AYON with a fake studio publishing away;
[AGENTS.md](AGENTS.md) maps the code for people and coding agents alike.

## Credits and licence

[Apache License 2.0](LICENSE). Built on [three.js](https://threejs.org) (MIT), the
[KayKit Medieval Hexagon Pack](https://kaylousberg.itch.io/kaykit-medieval-hexagon) by Kay Lousberg
(CC0), and buildings generated with [Hyper3D Rodin](https://hyper3d.ai); see [NOTICE](NOTICE).
Snow Globe is an independent addon, not affiliated with Ynput.
