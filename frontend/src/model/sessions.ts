// Who works in which application on which task, as far as AYON knows.
// AYON is told when a workfile is saved, not when an application opens or closes:
// a workfile saved a short while ago is taken for a session still open.

/** A workfile as AYON keeps it: who saved it last, when, for which task. */
export interface Workfile {
  taskType: string | null
  /** The folder of its task, as '/sq01/sh010': the view narrowed to some folders keeps only theirs. */
  folderPath: string
  path: string
  author: string
  savedAt: number
  /** The application AYON was told it was saved from, if it was. */
  host: string | null
}

/** A session taken as open: an artist in an application, on a task, who saved a workfile at `savedAt`. */
export interface Sitting {
  author: string
  app: string
  savedAt: number
}

/** A workfile saved this recently is taken for a session still open. */
export const OPEN_MS = 30 * 60_000

/** The application by the end of a workfile's name. */
const APPS: [RegExp, string][] = [
  [/\.m[ab]$/, 'Maya'],
  [/\.nk$/, 'Nuke'],
  [/\.hip(nc|lc)?$/, 'Houdini'],
  [/\.blend$/, 'Blender'],
  [/\.spp$/, 'Substance'],
  [/\.hrox$/, 'Hiero'],
  [/\.psd$/, 'Photoshop'],
  [/\.aep$/, 'After Effects'],
  [/\.max$/, '3ds Max'],
  [/\.c4d$/, 'Cinema 4D'],
  [/\.ztl$/, 'ZBrush'],
  [/\.(prproj)$/, 'Premiere'],
  [/\.(kra)$/, 'Krita'],
  [/\.(usd[ac]?)$/, 'USD'],
]

/** The application a workfile is opened in: by its name, else as AYON was told, else unknown. */
export function appOf({ path, host }: Pick<Workfile, 'path' | 'host'>): string {
  const byName = APPS.find(([ending]) => ending.test(path.toLowerCase()))?.[1]
  if (byName) return byName
  return host ? host.charAt(0).toUpperCase() + host.slice(1) : 'an application'
}

/** The sessions taken as open at `now`, by task type: one per artist and application, the latest saved first. */
export function openSessions(workfiles: Workfile[], now: number): Map<string, Sitting[]> {
  const latest = new Map<string, Sitting & { taskType: string }>()
  for (const workfile of workfiles) {
    if (!workfile.taskType || workfile.savedAt <= now - OPEN_MS || workfile.savedAt > now + 60_000) continue
    const sitting = { taskType: workfile.taskType, author: workfile.author, app: appOf(workfile), savedAt: workfile.savedAt }
    const key = `${sitting.taskType} ${sitting.author} ${sitting.app}`
    if ((latest.get(key)?.savedAt ?? 0) < sitting.savedAt) latest.set(key, sitting)
  }
  const byTask = new Map<string, Sitting[]>()
  for (const { taskType, ...sitting } of [...latest.values()].sort((one, other) => other.savedAt - one.savedAt)) {
    byTask.set(taskType, [...(byTask.get(taskType) ?? []), sitting])
  }
  return byTask
}
