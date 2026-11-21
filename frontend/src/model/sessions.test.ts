import { describe, expect, it } from 'vitest'
import { appOf, OPEN_MS, openSessions, type Workfile } from './sessions'

const NOW = Date.parse('2026-11-22T15:00:00Z')
const saved = (minutesAgo: number, extra: Partial<Workfile> = {}): Workfile => ({ taskType: 'Animation', folderPath: '/sq01/sh010', path: '/work/sh010_animation_v003.ma', author: 'anna', savedAt: NOW - minutesAgo * 60_000, host: null, ...extra })

describe('appOf', () => {
  it.each([
    ['/w/a.ma', 'Maya'],
    ['/w/a.MB', 'Maya'],
    ['/w/comp_v002.nk', 'Nuke'],
    ['/w/fx.hiplc', 'Houdini'],
    ['/w/edit.hrox', 'Hiero'],
  ])('reads %s as %s', (path, app) => expect(appOf({ path, host: null })).toBe(app))

  it('falls back on what AYON was told, then on nothing it pretends to know', () => {
    expect(appOf({ path: '/w/a.xyz', host: 'tvpaint' })).toBe('Tvpaint')
    expect(appOf({ path: '/w/a.xyz', host: null })).toBe('an application')
  })
})

describe('openSessions', () => {
  it('takes a workfile saved within the last half hour for an open session', () => {
    expect(openSessions([saved(5)], NOW).get('Animation')).toEqual([{ author: 'anna', app: 'Maya', savedAt: NOW - 5 * 60_000 }])
    expect(openSessions([saved(OPEN_MS / 60_000 + 1)], NOW).size).toBe(0)
  })

  it('keeps one session per artist and application, the latest saved first', () => {
    const sessions = openSessions([saved(20), saved(3), saved(10, { author: 'boris', path: '/w/x.nk' })], NOW).get('Animation')!
    expect(sessions.map(({ author, app }) => `${author} ${app}`)).toEqual(['anna Maya', 'boris Nuke'])
    expect(sessions[0].savedAt).toBe(NOW - 3 * 60_000)
  })

  it('leaves out workfiles of no task', () => {
    expect(openSessions([saved(1, { taskType: null })], NOW).size).toBe(0)
  })
})
