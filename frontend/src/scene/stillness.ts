// Someone who asked their system for less motion gets a still snow globe: what only decorates stands still or is not
// there (rain and snow hang in the air, the trees do not sway, no bird, butterfly or fish), while what tells the work
// (the boxes on their way, the smoke of a busy workshop) still moves.
const query = matchMedia('(prefers-reduced-motion: reduce)')

/** Whether the snow globe is to keep still: asked each time, so that a change of the system's setting is followed. */
export const isStill = () => query.matches
