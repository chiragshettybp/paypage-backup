import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { PageMetaBar } from './PageMetaBar'
import { AuditStampChip } from './AuditStampChip'

describe('PageMetaBar', () => {
  it('renders authoritative and derived source labels', () => {
    render(
      <PageMetaBar
        sources={[
          { label: 'Ledger', kind: 'authoritative' },
          { label: 'Trend', kind: 'derived' },
        ]}
        updatedAt="2026-09-21T10:30:00.000Z"
      />,
    )
    expect(screen.getByText('Ledger')).toBeInTheDocument()
    expect(screen.getByText('Trend')).toBeInTheDocument()
    expect(screen.getByText(/Updated/)).toBeInTheDocument()
  })

  it('omits the updated timestamp when absent', () => {
    render(<PageMetaBar />)
    expect(screen.queryByText(/Updated/)).not.toBeInTheDocument()
  })
})

describe('AuditStampChip', () => {
  it('shows the actor and formatted timestamp', () => {
    render(<AuditStampChip actor="admin@paypage.in" timestamp="2026-09-21T10:30:00.000Z" />)
    expect(screen.getByText('admin@paypage.in')).toBeInTheDocument()
    expect(screen.getByText(/2026/)).toBeInTheDocument()
  })
})