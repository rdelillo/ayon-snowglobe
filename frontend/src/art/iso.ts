import type Phaser from 'phaser'
import type { Ground, Spot } from '../model/layout'

/** A tile is a diamond, 64 pixels wide and 32 tall. */
export const HALF_W = 32
export const HALF_H = 16

const GROUND_COLORS: Record<Ground, number[]> = {
  grass: [0x6fae5a, 0x69a655],
  plaza: [0xcdb07a, 0xc7a973],
  bank: [0xdcc893, 0xd6c18a],
  water: [0x4f97c9, 0x4a90c2],
  field: [0xe3c35a, 0xd9b84f],
  dock: [0x8a6a45, 0x7d5f3d],
}

/** Tile coordinates to pixels: +x goes down-right, +y goes down-left. */
export function toScreen({ x, y }: Spot): { x: number; y: number } {
  return { x: (x - y) * HALF_W, y: (x + y) * HALF_H }
}

export function fillPolygon(graphics: Phaser.GameObjects.Graphics, color: number, points: number[][]) {
  graphics.fillStyle(color).beginPath()
  points.forEach(([x, y], index) => (index ? graphics.lineTo(x, y) : graphics.moveTo(x, y)))
  graphics.closePath().fillPath()
}

/** Paint every tile of a rectangular map; two shades per ground make a soft checker. */
export function paintGround(
  graphics: Phaser.GameObjects.Graphics,
  from: Spot,
  to: Spot,
  groundAt: (spot: Spot) => Ground,
) {
  for (let x = from.x; x <= to.x; x++) {
    for (let y = from.y; y <= to.y; y++) {
      const { x: left, y: top } = toScreen({ x, y })
      fillPolygon(graphics, GROUND_COLORS[groundAt({ x, y })][Math.abs(x + y) % 2], [
        [left, top - HALF_H],
        [left + HALF_W, top],
        [left, top + HALF_H],
        [left - HALF_W, top],
      ])
    }
  }
}
