import { describe, expect, it } from 'vitest'
import { arrivalOf, fateOf, rulesOf, tallyOf, type Rules } from './rules'

const rules: Rules = { sentBackStatuses: ['Retake'] }

describe('arrivalOf', () => {
  it('sends an ordinary publish along the road', () => {
    expect(arrivalOf({ host: 'maya', machine: 'anna-pc' })).toBe('road')
    expect(arrivalOf({ host: null, machine: null })).toBe('road')
  })

  it('parachutes what the Tray Publisher or an editorial application published', () => {
    for (const host of ['traypublisher', 'hiero', 'resolve', 'flame', 'premiere']) expect(arrivalOf({ host, machine: 'anna-pc' })).toBe('parachute')
  })

  it('harvests a publish made on a farm machine, whatever its application', () => {
    for (const machine of ['render-042', 'sim-farm-01', 'deadline-node3', 'Blade12']) expect(arrivalOf({ host: 'nuke', machine })).toBe('harvest')
    expect(arrivalOf({ host: 'hiero', machine: 'render-001' })).toBe('harvest')
  })

  it('cannot tell a farm publish when AYON does not know the machine', () => {
    expect(arrivalOf({ host: 'houdini', machine: null })).toBe('road')
  })
})

describe('fateOf', () => {
  it('delivers what Batch Delivery published', () => {
    expect(fateOf({ status: 'Pending review', host: 'batchdelivery' }, rules)).toBe('delivered')
  })

  it.each([
    ['Retake', 'sentBack'],
    ['Approved', 'kept'],
  ])('a version set to %s is %s', (status, fate) => {
    expect(fateOf({ status, host: 'nuke' }, rules)).toBe(fate)
  })
})

describe('tallyOf', () => {
  it('counts what was made, what is in review, sent back and delivered', () => {
    const day = [
      { status: 'Pending review', host: 'nuke', inReview: true },
      { status: 'Approved', host: 'batchdelivery', inReview: true },
      { status: 'Retake', host: 'maya', inReview: false },
      { status: 'Approved', host: 'maya', inReview: false },
    ]
    expect(tallyOf(day, rules)).toEqual({ made: 4, inReview: 2, sentBack: 1, delivered: 1 })
  })
})

describe('rulesOf', () => {
  /** AYON's default anatomy. */
  const DEFAULT = [
    { name: 'Not ready', state: 'not_started' },
    { name: 'In progress', state: 'in_progress' },
    { name: 'Pending review', state: 'in_progress' },
    { name: 'Approved', state: 'done' },
    { name: 'On hold', state: 'blocked' },
    { name: 'Omitted', state: 'blocked' },
  ]

  it('works on AYON defaults: on hold goes back, omitted does not', () => {
    expect(rulesOf(DEFAULT).sentBackStatuses).toEqual(['On hold'])
  })

  it('prefers the statuses whose name says it, whatever their state', () => {
    const statuses = [...DEFAULT, { name: 'Retake', state: 'in_progress' }, { name: 'Changes requested', state: 'blocked' }]
    expect(rulesOf(statuses).sentBackStatuses).toEqual(['Retake', 'Changes requested'])
  })

  it('leaves out the statuses that do not apply to versions', () => {
    const statuses = [{ name: 'Retake', state: 'blocked', scope: ['task'] }, { name: 'Rejected', state: 'blocked', scope: ['version'] }]
    expect(rulesOf(statuses).sentBackStatuses).toEqual(['Rejected'])
  })
})
