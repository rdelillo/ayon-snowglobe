# Snow Globe

**Your VFX pipeline, as a living snow globe.** An [AYON](https://ayon.ynput.io) addon that turns
every project into a little snowy town where each department is a workshop and each published
version a wrapped box you watch travel through the snow, live.

![A project opening as a snow globe, boxes travelling between its workshops](docs/images/hero.webp)

## But... why?

Why not?! I could never explain my job to my friends anyway.

> — What's a VFX pipeline?\
> — It's virtual plumbing for pretty pictures...\
> — Right... and you actually get paid to do that?\
> — Here, have a snow globe.

Coded with my friend [Claude](https://claude.com/claude-code).

| Live, by day | By night | A workshop's ledger |
| --- | --- | --- |
| ![Boxes on their way, the review screen, the news](docs/images/live.jpg) | ![Lanterns and lit windows at night](docs/images/night.jpg) | ![The ledger of the Animation workshop](docs/images/ledger.jpg) |

## What you see

| In AYON | In the snow globe |
| --- | --- |
| A department (task type) | A **workshop** flagged in its colour, growing as it publishes |
| A version is published | A box leaves the workshop for the plaza: by cart, raft or zipline |
| Ingested (Tray Publisher, editorial), rendered on the farm | The box comes down under a parachute, or flies in under a drone |
| A version is in review | It plays on the open-air **Review** screen |
| A version is delivered (Batch Delivery) | The canoe takes it down the river; one sent back goes home in red |
| Someone is working | A green light on the workshop's sign |

The **Studio** in the middle sums up the project; click any building to open its ledger. Opening the
tab replays the day so far as a timelapse, then the globe goes live. Day and night follow the real
clock.

> [!TIP]
> Press `C` for the cinematic mode: the camera tours the globe on its own, made for a screen on a
> studio wall. All the keys are in [docs/usage.md](docs/usage.md#keys).

## Try it

1. Download `snowglobe-<version>.zip` from the [latest release](../../releases/latest).
2. Upload it in AYON, under Studio settings > Bundles > Install addons, and add it to your bundle.
3. Open a project's **Snow Globe** tab.

> [!IMPORTANT]
> There is nothing to set up. The snow globe reads your pipeline from what AYON already records:
> ingests come from the Tray Publisher or an editorial application, deliveries from AYON's Batch
> Delivery, retakes from your statuses, farm renders from the machine's name.
> [How it reads your pipeline](docs/usage.md).

> [!NOTE]
> Nothing runs on the server: the page reads AYON with the connected user's own session, so everyone
> sees only what they may access. The only thing it ever writes is a comment typed in a ledger.
> [What it costs the server](docs/footprint.md).

## Contributing

Pull requests are welcome, from people and from coding agents alike. `main` is protected: every
change goes through a pull request, with CI green and a review. [CONTRIBUTING.md](CONTRIBUTING.md)
sets up a local AYON with a fake studio publishing away.

> [!TIP]
> Working with a coding agent? Point it at [AGENTS.md](AGENTS.md) first: commands, layout,
> vocabulary and the invariants not to break.

## Credits

- [three.js](https://threejs.org) (MIT), bundled in the page.
- [KayKit Medieval Hexagon Pack](https://kaylousberg.itch.io/kaykit-medieval-hexagon) by Kay Lousberg (CC0): the ground, trees and props.
- [Hyper3D Rodin](https://hyper3d.ai): the workshops and the buildings of the plaza, generated for this project.

Snow Globe is an independent addon, not affiliated with Ynput.
