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
 * Each quarter is a land with its own theme: the makers of assets work in forges, sawmills and gear works on sawdust,
 * the shots are made in towers, glasshouses, studios and projection halls on grey paving among tents, the rest keep
 * markets, shops, cottages and an observatory on pale flagstones.
 */
export const LANDS: Record<Quarter, Land> = {
  assets: { buildings: ['forge', 'sawmill', 'lumberyard', 'gearworks', 'glassworks', 'dyeworks', 'belltower'], roof: 'red', ground: 0xc79a62, props: ['resource_lumber', 'steam_cart', 'anvil', 'gear_crates', 'brass_owl', 'boiler', 'barrel'] },
  shots: { buildings: ['tower', 'glasshouse', 'projector', 'studio', 'animhall', 'gramophone', 'editinghouse', 'lighthouse', 'airdock', 'clocktower', 'domeobs'], roof: 'blue', ground: 0x9a9aa6, props: ['cargo', 'pump', 'crate_B_small', 'market_tent', 'signpost', 'bench', 'boiler'] },
  others: { buildings: ['clockmarket', 'windcottage', 'observatory', 'markethall', 'tradingpost', 'inventor', 'teashop', 'bakery', 'postoffice', 'stilthouse', 'treehouse', 'mushroom', 'windbakery', 'townhouse'], roof: 'yellow', ground: 0xe6d6a8, props: ['flower_cart', 'cat_on_barrels', 'pumpkins', 'beehives', 'postbox', 'well', 'bench', 'wheelbarrow'] },
}

