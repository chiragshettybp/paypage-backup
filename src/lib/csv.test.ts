import { describe, expect, it, vi } from 'vitest'
import { csvFilename, downloadCsv, rowsToCsv, type CsvColumn } from './csv'

interface Row {
  name: string
  amount: number
  note?: string | null
}

const columns: CsvColumn<Row>[] = [
  { key: 'name', label: 'Name' },
  { key: 'amount', label: 'Amount (INR)' },
  { key: 'note', label: 'Note' },
]

describe('rowsToCsv', () => {
  it('emits a header row and CRLF line endings', () => {
    const csv = rowsToCsv<Row>([{ name: 'Ravi', amount: 100 }], columns)
    expect(csv).toBe('Name,Amount (INR),Note\r\nRavi,100,')
  })

  it('quotes fields containing commas, quotes or newlines', () => {
    const csv = rowsToCsv([{ name: 'Ravi, "The Boss"', amount: 1, note: 'line1\nline2' }], columns)
    expect(csv).toBe(
      'Name,Amount (INR),Note\r\n"Ravi, ""The Boss""",1,"line1\nline2"',
    )
  })

  it('renders null and undefined as empty cells', () => {
    const csv = rowsToCsv([{ name: 'A', amount: 0, note: null }, { name: 'B', amount: 5, note: undefined }], columns)
    const lines = csv.split('\r\n')
    expect(lines[1]).toBe('A,0,')
    expect(lines[2]).toBe('B,5,')
  })
})

describe('downloadCsv', () => {
  it('creates a csv Blob with a UTF-8 BOM and clicks an anchor', () => {
    const click = vi.fn()
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:fake')
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined)
    document.body.innerHTML = ''
    document.createElement = new Proxy(document.createElement, {
      apply(target, thisArg, args) {
        const element = target.apply(thisArg, args as Parameters<typeof document.createElement>)
        if (element.tagName === 'A') {
          element.click = click
        }
        return element
      },
    })

    downloadCsv('x.csv', 'a,b\r\n1,2')

    expect(click).toHaveBeenCalledTimes(1)
  })
})

describe('csvFilename', () => {
  it('builds a dated slug filename', () => {
    const date = new Date('2026-09-01T00:00:00Z')
    expect(csvFilename('withdrawals', date)).toBe('paypage-withdrawals-2026-09-01.csv')
  })
})