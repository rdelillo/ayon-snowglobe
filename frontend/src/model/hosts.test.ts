import { describe, expect, it } from 'vitest'
import { hostName, hostsByTask, monogram } from './hosts'

describe('hostsByTask', () => {
  it('gives each task type its applications, the most used first', () => {
    const hosts = hostsByTask([
      { taskType: 'Lighting', host: 'houdini' },
      { taskType: 'Lighting', host: 'maya' },
      { taskType: 'Lighting', host: 'Maya' },
      { taskType: 'Compositing', host: 'nuke' },
    ])
    expect(hosts.get('Lighting')).toEqual(['maya', 'houdini'])
    expect(hosts.get('Compositing')).toEqual(['nuke'])
  })

  it('leaves out workfiles of no task or of no known application', () => {
    expect(hostsByTask([{ taskType: null, host: 'maya' }, { taskType: 'Edit', host: null }]).size).toBe(0)
  })
})

describe('monogram', () => {
  it('stands for an application in two letters', () => {
    expect(monogram('nuke')).toBe('Nk')
    expect(monogram('tvpaint')).toBe('Tv')
    expect(monogram('x')).toBe('X')
    expect(monogram('')).toBe('?')
  })
})

describe('hostName', () => {
  it('writes the name of an application', () => {
    expect(hostName('maya')).toBe('Maya')
  })
})
