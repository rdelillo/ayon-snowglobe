// The applications a workshop works in, as AYON knows them from the workfiles saved: Maya, Nuke, Houdini.

/** The applications of each task type, the most used first, by AYON's own names for them ('maya', 'nuke'). */
export function hostsByTask(workfiles: { taskType: string | null; host: string | null }[]): Map<string, string[]> {
  const counted = new Map<string, Map<string, number>>()
  for (const { taskType, host } of workfiles) {
    if (!taskType || !host) continue
    const ofTask = counted.get(taskType) ?? new Map<string, number>()
    ofTask.set(host.toLowerCase(), (ofTask.get(host.toLowerCase()) ?? 0) + 1)
    counted.set(taskType, ofTask)
  }
  return new Map([...counted].map(([taskType, ofTask]) => [taskType, [...ofTask].sort(([, one], [, other]) => other - one).map(([host]) => host)]))
}

/** The name of an application as written: 'Maya', 'Substancepainter'. */
export const hostName = (host: string) => host.charAt(0).toUpperCase() + host.slice(1)

/** Two letters that stand for an application whose icon AYON does not have: 'Ma', 'Nk'. */
export function monogram(host: string): string {
  const letters = host.replace(/[^a-z0-9]/gi, '')
  if (!letters) return '?'
  const known: Record<string, string> = { nuke: 'Nk', houdini: 'Ho', blender: 'Bl', maya: 'Ma', substancepainter: 'Sp', photoshop: 'Ps', aftereffects: 'Ae', hiero: 'Hi', unreal: 'Ue' }
  return known[letters.toLowerCase()] ?? letters.charAt(0).toUpperCase() + (letters.charAt(1) ?? '').toLowerCase()
}
