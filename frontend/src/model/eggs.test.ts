import { describe, expect, it } from 'vitest'
import { isSecret, SECRET_CODE, versionNote } from './eggs'

describe('easter eggs', () => {
  it('notices a few version numbers only', () => {
    expect(versionNote('modelHero v042')).toBeDefined()
    expect(versionNote('renderSh010 v100')).toBeDefined()
    expect(versionNote('modelHero v041')).toBeUndefined()
    expect(versionNote('no number')).toBeUndefined()
  })

  it('opens on the secret code, whatever came before', () => {
    expect(isSecret(['x', ...SECRET_CODE])).toBe(true)
    expect(isSecret(SECRET_CODE.slice(1))).toBe(false)
    expect(isSecret([...SECRET_CODE.slice(0, -1), 'A'])).toBe(true)
  })
})
