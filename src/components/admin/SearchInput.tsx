import { useEffect, useRef, useState } from 'react'
import { Search, X } from 'lucide-react'
import { cn } from '../../lib/utils'

interface SearchInputProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  label?: string
  delayMs?: number
  className?: string
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search…',
  label = 'Search',
  delayMs = 300,
  className,
}: SearchInputProps) {
  const [inputValue, setInputValue] = useState(value)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    setInputValue(value)
  }, [value])

  useEffect(() => {
    return () => {
      if (timer.current !== undefined) window.clearTimeout(timer.current)
    }
  }, [])

  function handleChange(next: string) {
    setInputValue(next)
    if (timer.current !== undefined) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      onChange(next.trim())
    }, delayMs)
  }

  return (
    <div className={cn('relative w-full max-w-xs', className)}>
      <label htmlFor="admin-search" className="sr-only">
        {label}
      </label>
      <Search
        className="pointer-events-none absolute inset-y-0 left-3 m-auto size-4 text-muted"
        aria-hidden="true"
      />
      <input
        id="admin-search"
        type="search"
        role="searchbox"
        value={inputValue}
        placeholder={placeholder}
        onChange={(event) => handleChange(event.target.value)}
        className="h-11 w-full rounded-xl border border-border bg-surface pl-9 pr-9 text-sm leading-5 text-foreground transition-[background-color,color,border-color,box-shadow,transform] duration-[var(--motion-fast)] placeholder:text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      />
      {inputValue ? (
        <button
          type="button"
          onClick={() => handleChange('')}
          aria-label="Clear search"
          className="absolute inset-y-0 right-2.5 m-auto inline-flex size-6 items-center justify-center rounded-full text-muted transition-colors duration-[var(--motion-fast)] hover:bg-surface-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  )
}