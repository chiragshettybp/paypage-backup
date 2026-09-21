import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { TabPanel } from './TabPanel'

describe('TabPanel', () => {
  const tabs = [
    { key: 'profile', label: 'Profile', content: <p>Profile body</p> },
    { key: 'financials', label: 'Financials', content: <p>Financials body</p> },
  ]

  it('renders the active tab content', () => {
    render(
      <TabPanel
        tabs={tabs}
        selectedKey="profile"
        onSelectionChange={vi.fn()}
        ariaLabel="Creator detail"
      />,
    )
    expect(screen.getByText('Profile body')).toBeInTheDocument()
    expect(screen.queryByText('Financials body')).not.toBeInTheDocument()
  })

  it('reports tab switches for URL-state handling', () => {
    const onSelectionChange = vi.fn()
    render(
      <TabPanel
        tabs={tabs}
        selectedKey="profile"
        onSelectionChange={onSelectionChange}
        ariaLabel="Creator detail"
      />,
    )
    fireEvent.click(screen.getByText('Financials'))
    expect(onSelectionChange).toHaveBeenCalledWith('financials')
  })
})