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

/** What makes a land of the village look its own, as in a theme park. */
export interface Land {
  name: string
  /** The kinds of buildings of the pack it is built of, taken in turn. */
  buildings: string[]
  /** The colour of all its roofs, among the pack's: a land is told from afar by it. */
  roof: 'red' | 'yellow' | 'green' | 'blue'
  /** The ground around its workshops. */
  ground: number
  /** What lies about its yards, taken in turn. */
  props: string[]
}

/**
 * Each quarter is a land with its own theme: the makers of assets work in red forges and sawmills on sawdust,
 * the shots are made in blue halls on grey paving among tents, the rest is a yellow market on pale flagstones.
 */
export const LANDS: Record<Quarter, Land> = {
  assets: { name: "Makers' Hollow", buildings: ['blacksmith', 'lumbermill'], roof: 'red', ground: 0xc79a62, props: ['resource_lumber', 'barrel', 'sack', 'pallet'] },
  shots: { name: 'Studio Row', buildings: ['tavern', 'barracks', 'archeryrange'], roof: 'blue', ground: 0x9a9aa6, props: ['tent', 'crate_B_small', 'bucket_water', 'tent'] },
  others: { name: 'Market Lane', buildings: ['market', 'home_A', 'home_B'], roof: 'yellow', ground: 0xe6d6a8, props: ['wheelbarrow', 'crate_B_small', 'barrel', 'sack'] },
}

/** How many of these versions each land made, the busiest first: those without a task type belong to no land. */
export function countByLand(taskTypes: (string | null)[]): [Quarter, number][] {
  const byLand = new Map<Quarter, number>()
  for (const taskType of taskTypes) if (taskType) byLand.set(quarterOf(taskType), (byLand.get(quarterOf(taskType)) ?? 0) + 1)
  return [...byLand].sort(([, one], [, other]) => other - one)
}
