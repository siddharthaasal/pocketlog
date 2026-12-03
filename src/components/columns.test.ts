import { describe, expect, it } from 'vitest'
import { parseHidden, type ColumnDef } from './columns'

const columns: ColumnDef[] = [
  { key: 'name', label: 'Name', locked: true },
  { key: 'gain', label: 'Gain' },
  { key: 'asOf', label: 'As of' },
]

describe('parseHidden', () => {
  it('reads the stored hidden columns', () => {
    expect([...parseHidden('["gain","asOf"]', columns)]).toEqual(['gain', 'asOf'])
  })

  it('never hides a locked column, and drops columns that no longer exist', () => {
    expect([...parseHidden('["name","gone","gain"]', columns)]).toEqual(['gain'])
  })

  it('shows everything when nothing or something broken is stored', () => {
    expect(parseHidden(null, columns).size).toBe(0)
    expect(parseHidden('not json', columns).size).toBe(0)
    expect(parseHidden('{"gain":true}', columns).size).toBe(0)
    expect(parseHidden('[1, null]', columns).size).toBe(0)
  })
})
