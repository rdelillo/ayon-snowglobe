import { describe, expect, it } from 'vitest'
import { arrivalOf, fateOf, tallyOf, type Rules } from './rules'

const rules: Rules = {
  ingestTaskTypes: ['Ingest', 'Edit'],
  deliveredStatuses: ['Delivered'],
  sentBackStatuses: ['Retake'],
  farmMachines: '^render',
  endOfDay: 18,
}

describe('arrivalOf', () => {
  it('sends an ordinary publish along the road', () => {
    expect(arrivalOf({ taskType: 'Animation', machine: 'anna-pc' }, rules)).toBe('road')
    expect(arrivalOf({ taskType: null, machine: null }, rules)).toBe('road')
  })

  it('parachutes a publish made from an ingest task', () => {
    expect(arrivalOf({ taskType: 'Edit', machine: 'anna-pc' }, rules)).toBe('parachute')
  })

  it('harvests a publish made on a farm machine, whatever its task', () => {
    expect(arrivalOf({ taskType: 'Lighting', machine: 'Render-042' }, rules)).toBe('harvest')
    expect(arrivalOf({ taskType: 'Edit', machine: 'render-001' }, rules)).toBe('harvest')
  })

  it('cannot tell a farm publish when AYON does not know the machine', () => {
    expect(arrivalOf({ taskType: 'Lighting', machine: null }, rules)).toBe('road')
  })

  it('knows no farm when the expression is empty or invalid', () => {
    expect(arrivalOf({ taskType: 'Lighting', machine: 'render-042' }, { ...rules, farmMachines: '' })).toBe('road')
    expect(arrivalOf({ taskType: 'Lighting', machine: 'render-042' }, { ...rules, farmMachines: '(' })).toBe('road')
  })
})

describe('fateOf', () => {
  it.each([
    ['Delivered', 'delivered'],
    ['Retake', 'sentBack'],
    ['Approved', 'kept'],
  ])('a version set to %s is %s', (status, fate) => {
    expect(fateOf(status, rules)).toBe(fate)
  })
})

describe('tallyOf', () => {
  it('counts what was made, what is in review, sent back and delivered', () => {
    const day = [
      { status: 'Pending review', inReview: true },
      { status: 'Delivered', inReview: true },
      { status: 'Retake', inReview: false },
      { status: 'Approved', inReview: false },
    ]
    expect(tallyOf(day, rules)).toEqual({ made: 4, inReview: 2, sentBack: 1, delivered: 1 })
  })
})
