import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Receipt } from 'lucide-react'
import { ModuleGuardPanel } from './ActivityPanels'

describe('ModuleGuardPanel', () => {
  it('marks pending modules as unavailable with a phase reference', () => {
    render(
      <MemoryRouter>
        <ModuleGuardPanel title="Recent orders" icon={Receipt} view="orders" phase={8} moduleLabel="Orders" />
      </MemoryRouter>,
    )
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.getByText(/Orders module in Phase 8/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View all' })).toHaveAttribute('href', '/admin?view=orders')
  })
})