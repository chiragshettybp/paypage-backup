import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { SearchInput } from './SearchInput'

describe('SearchInput', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('debounces onChange to 300 ms', () => {
    const onChange = vi.fn()
    render(<SearchInput value="" onChange={onChange} />)
    const input = screen.getByRole('searchbox')
    fireEvent.change(input, { target: { value: 'ravi' } })
    expect(onChange).not.toHaveBeenCalled()
    vi.advanceTimersByTime(300)
    expect(onChange).toHaveBeenCalledWith('ravi')
  })

  it('trims the emitted value and ignores intermediate keystrokes', () => {
    const onChange = vi.fn()
    render(<SearchInput value="" onChange={onChange} />)
    const input = screen.getByRole('searchbox')
    fireEvent.change(input, { target: { value: 'r' } })
    vi.advanceTimersByTime(100)
    fireEvent.change(input, { target: { value: 'ravi ' } })
    vi.advanceTimersByTime(300)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('ravi')
  })

  it('syncs with an externally controlled value', () => {
    const { rerender } = render(<SearchInput value="hello" onChange={vi.fn()} />)
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('hello')
    rerender(<SearchInput value="world" onChange={vi.fn()} />)
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('world')
  })
})