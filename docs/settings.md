# Settings and keys

In AYON, under Studio settings > Snow Globe (each can be overridden per project):

| Setting | Default | Meaning |
| --- | --- | --- |
| Ingest task types | `Edit` | Versions published from these task types arrive by parachute |
| Delivered statuses | `Delivered` | Versions set to these statuses leave by canoe |
| Sent back statuses | `Retake`, `Changes requested`, `Rejected` | Versions set to these statuses go back to their workshop |
| Render farm machines | empty | A regular expression matching the farm's machine names, e.g. `^render` |

Statuses are matched by name: use the names of your own projects. A farm publish is recognised by
the machine it was published from (the version's `machine` attribute).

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
| `F` | Frames per second and quality step |
| `Tab` `Enter` `Esc` | Go from sign to sign, open a ledger, close it |
