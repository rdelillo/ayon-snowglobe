// Which quarter of the village a department belongs to, by the name of its task type.
// AYON does not say whether a task type works on assets or on shots: the usual names tell it.

export type Quarter = 'assets' | 'shots' | 'others'

/** Words found in the names of task types that work on assets, and on shots. */
const ASSET_WORDS = ['art', 'concept', 'design', 'model', 'sculpt', 'textur', 'surfac', 'lookdev', 'shading', 'rig', 'groom', 'hair', 'asset']
const SHOT_WORDS = ['layout', 'anim', 'fx', 'effect', 'sim', 'cfx', 'light', 'render', 'comp', 'roto', 'matchmove', 'track', 'edit', 'setdress', 'crowd', 'shot', 'prep', 'grade']

/** The quarter of a task type: shots win over assets ('Layout' before 'Art' in 'Layout Art'), anything else stands apart. */
export function quarterOf(taskType: string): Quarter {
  const name = taskType.toLowerCase()
  if (SHOT_WORDS.some((word) => name.includes(word))) return 'shots'
  if (ASSET_WORDS.some((word) => name.includes(word))) return 'assets'
  return 'others'
}
