# How it reads your pipeline, and its keys

There is nothing to set up. The snow globe reads your pipeline from what AYON already records: the
application each version was published from (its `host_name`), the machine, and the project's statuses.

| What | How it is recognised | For example |
| --- | --- | --- |
| Ingest | Published from the Tray Publisher or an editorial application: Hiero, Resolve, Flame, Premiere | `traypublisher`, `hiero` |
| Delivered | Published by AYON's [Batch Delivery](https://help.ayon.app/articles/1653353-introduction-ayon-batch-delivery) | `batchdelivery` |
| Sent back | Statuses named like retake, reject, redo, changes or revision; if none, those AYON calls *blocked* | `On hold` |
| Render farm | The version's `machine` named like farm, render, deadline or blade | `render-042`, `farm-07` |

A status that says the version was dropped (omitted, cancelled, skipped) is never a send-back, and
a status named like a retake counts only if it applies to versions. The rules and their tests are in
[`frontend/src/model/rules.ts`](../frontend/src/model/rules.ts).

## Quality

The page picks its quality from the machine it runs on, and steps down by itself if frames drop.
To force one, add `?quality=low|medium|high|plain|none` to the page's address, or run
`localStorage.setItem('snowglobe-quality', 'low')` in the browser's console. `F` shows the frames per
second and the quality step.

## Keys

| Key | Does |
| --- | --- |
| `R` / `←` `→` | Replay the span shown / move along the replay |
| `Space` | Show the whole snow globe |
| `I` `N` `S` | Activity layer, news, snowfall |
| `L` | Light: the hour's, held to day, or held to night |
| `C` | Cinematic mode, for a screen on a wall |
| `D` | Showcase: the camera visits each part of the globe, then shows it whole |
| `/` | Search the open ledger |
| `F` | Frames per second and quality step |
| `Tab` `Enter` `Esc` | Go from sign to sign, open a ledger, close it |
