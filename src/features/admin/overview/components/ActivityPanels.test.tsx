import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Receipt } from 'lucide-react'
import { ModuleGuardPanel } from './ActivityPanels'

describe('ModuleGuardPanel', () => {
  it('points to the module with a View all link', () => {
    render(
      <MemoryRouter>
        <ModuleGuardPanel title="Recent orders" icon={Receipt} view="orders" moduleLabel="Orders" />
      </MemoryRouter>,
    )
    expect(screen.getByText(/Open orders to see the latest activity/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View all' })).toHaveAttribute('href', '/admin?view=orders')
  })
})