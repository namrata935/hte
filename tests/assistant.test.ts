import { beforeAll, describe, expect, it } from 'vitest'
import { SUGGESTIONS, answer, createSim, triggerSurge, type SimState } from '../src/sim'

let s: SimState
beforeAll(() => {
  s = createSim(31, 4)
})

describe('assistant', () => {
  it('answers every suggested question with text', () => {
    for (const q of SUGGESTIONS) expect(answer(s, q).text.length).toBeGreaterThan(10)
  })
  it('reports boarding and reflects a surge', () => {
    const calm = answer(s, 'how is ED boarding?').text
    const surge = answer(triggerSurge(s).state, 'how is ED boarding?').text
    expect(calm).toMatch(/boarding/)
    expect(surge).toMatch(/surge is active/)
  })
  it('looks up a bed and offers to open it', () => {
    const r = answer(s, 'what is happening with ms-a-05?')
    expect(r.text).toMatch(/MS-A-05/)
    expect(r.actions?.[0].bedId).toBe('msa-5')
  })
  it('summarises a unit and falls back gracefully', () => {
    expect(answer(s, 'how is cardiology?').text).toMatch(/Cardiology/)
    expect(answer(s, 'asdfgh').text).toMatch(/hospital questions/)
  })
})

describe('assistant scope', () => {
  it('greets, and declines non-hospital questions politely', () => {
    expect(answer(s, 'hello').text).toMatch(/Hi!/)
    expect(answer(s, 'who is the president of mars').text).toMatch(/only answer hospital questions/)
  })
})
