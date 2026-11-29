import { describe, expect, it } from 'vitest'
import inlined from './kit.glb?inline'

// The 3D models the snow globe is drawn with, as tools/pack_kit.py packs them: one valid glTF file, made lighter.
const file = Uint8Array.from(atob(inlined.split(',')[1]), (character) => character.charCodeAt(0))
const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
const jsonLength = view.getUint32(12, true)
const document = JSON.parse(new TextDecoder().decode(file.subarray(20, 20 + jsonLength)))
const binaryLength = view.getUint32(20 + jsonLength, true)

const SIZES: Record<number, number> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 }
const COUNTS: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }

describe('kit.glb', () => {
  it('is a glTF file whose length is its own', () => {
    expect(new TextDecoder().decode(file.subarray(0, 4))).toBe('glTF')
    expect(view.getUint32(8, true)).toBe(file.byteLength)
    expect(document.buffers[0].byteLength).toBeLessThanOrEqual(binaryLength)
  })

  it('keeps every piece of data within its view, and every view within the buffer, on four bytes', () => {
    for (const { byteOffset = 0, byteLength } of document.bufferViews) {
      expect(byteOffset % 4).toBe(0)
      expect(byteOffset + byteLength).toBeLessThanOrEqual(binaryLength)
    }
    for (const accessor of document.accessors) {
      const { byteLength, byteStride } = document.bufferViews[accessor.bufferView]
      const element = SIZES[accessor.componentType] * COUNTS[accessor.type]
      expect((accessor.count - 1) * (byteStride ?? element) + element).toBeLessThanOrEqual(byteLength)
    }
  })

  it('is made lighter: normals on bytes, texture coordinates on shorts', () => {
    expect(document.extensionsRequired).toContain('KHR_mesh_quantization')
    for (const mesh of document.meshes) {
      const { NORMAL, TEXCOORD_0 } = mesh.primitives[0].attributes
      expect(document.accessors[NORMAL]).toMatchObject({ componentType: 5120, normalized: true })
      expect(document.accessors[TEXCOORD_0]).toMatchObject({ componentType: 5123, normalized: true })
    }
  })
})
