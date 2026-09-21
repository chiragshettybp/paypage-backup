import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { DataTable, type DataTableColumn } from './DataTable'

interface Row {
  id: string
  name: string
  balance: number
}

const rows: Row[] = [
  { id: '1', name: 'alice', balance: 100 },
  { id: '2', name: 'bob', balance: 50 },
]

const columns: DataTableColumn<Row>[] = [
  { key: 'name', header: 'Name', sortable: true, sortValue: (row) => row.name, render: (row) => row.name },
  { key: 'balance', header: 'Balance', align: 'right', sortable: true, sortValue: (row) => row.balance, render: (row) => row.balance },
]

describe('DataTable', () => {
  it('renders column headers and row cells', () => {
    render(
      <MemoryRouter>
        <DataTable columns={columns} rows={rows} rowKey={(row) => row.id} ariaLabel="Creditors" />
      </MemoryRouter>,
    )
    expect(screen.getByRole('table', { name: 'Creditors' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Name' })).toBeInTheDocument()
    expect(screen.getByRole('columnheader', { name: 'Balance' })).toBeInTheDocument()
    expect(screen.getAllByRole('row')).toHaveLength(3)
    expect(screen.getByText('alice')).toBeInTheDocument()
    expect(screen.getByText('bob')).toBeInTheDocument()
  })

  it('calls onSortChange when a sortable header is clicked and reflects aria-sort', () => {
    const onSortChange = vi.fn()
    render(
      <MemoryRouter>
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
          ariaLabel="Creditors"
          sortKey="name"
          sortDir="asc"
          onSortChange={onSortChange}
        />
      </MemoryRouter>,
    )
    const nameHeader = screen.getByRole('columnheader', { name: 'Name' })
    expect(nameHeader).toHaveAttribute('aria-sort', 'ascending')
    fireEvent.click(screen.getByRole('button', { name: /Name/ }))
    expect(onSortChange).toHaveBeenCalledWith('name')
  })

  it('renders rows as links when rowHref is provided', () => {
    render(
      <MemoryRouter>
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
          ariaLabel="Creditors"
          rowHref={(row) => `/admin/creators/${row.id}`}
        />
      </MemoryRouter>,
    )
    expect(screen.getAllByRole('link')).toHaveLength(2)
    expect(screen.getByRole('link', { name: /alice/ })).toHaveAttribute('href', '/admin/creators/1')
  })

  it('fires onRowClick for clickable rows', () => {
    const onRowClick = vi.fn()
    render(
      <MemoryRouter>
        <DataTable
          columns={columns}
          rows={rows}
          rowKey={(row) => row.id}
          ariaLabel="Creditors"
          onRowClick={onRowClick}
        />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByText('bob'))
    expect(onRowClick).toHaveBeenCalledWith(rows[1])
  })
})