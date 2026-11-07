import type Phaser from 'phaser'
import type { Spot } from '../model/layout'

/** The top of a ground block is a diamond, 94 pixels wide and 54 tall: the size of the pack's tiles. */
export const HALF_W = 47
export const HALF_H = 27
/** A ground block shows this many pixels of earth under its top face. */
export const BLOCK_DEPTH = 43

export type Point = { x: number; y: number }

/** Tile coordinates to pixels, at the centre of the tile's top face: +x goes down-right, +y goes down-left. */
export function toScreen({ x, y }: Spot): Point {
  return { x: (x - y) * HALF_W, y: (x + y) * HALF_H }
}

/** Every drawing has the dark outline of the pack's pictures. */
const OUTLINE = 0x33263a

export function fillShape(graphics: Phaser.GameObjects.Graphics, color: number, points: number[][]) {
  graphics.fillStyle(color).beginPath()
  points.forEach(([x, y], index) => (index ? graphics.lineTo(x, y) : graphics.moveTo(x, y)))
  graphics.closePath().fillPath()
}

/** A filled shape with its outline. */
export function drawShape(graphics: Phaser.GameObjects.Graphics, color: number, points: number[][]) {
  fillShape(graphics, color, points)
  graphics.lineStyle(3, OUTLINE).strokePath()
}
