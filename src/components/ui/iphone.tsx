import type { ReactNode } from 'react'

interface IphoneProps {
  children?: ReactNode
  className?: string
}

/**
 * iPhone chassis primitive. Screen content is passed as children and rendered
 * inside the inset display area; the frame itself is self-contained.
 */
export function Iphone({ children, className = '' }: IphoneProps) {
  return (
    <div
      className={`relative flex h-[460px] w-[240px] justify-center rounded-[2rem] border-4 border-black bg-linear-to-b from-gray-100 to-gray-200 ${className}`}
      style={{
        boxShadow: '0 8px 20px rgba(0, 0, 0, 0.15)',
      }}
    >
      <span
        aria-hidden="true"
        className="absolute left-1/2 top-0 z-20 h-2 w-20 -translate-x-1/2 rounded-b-xl border border-black bg-black"
      />

      <span
        aria-hidden="true"
        className="absolute -left-2 top-24 h-7 w-2 rounded-md border-4 border-black bg-gray-100"
      />
      <span
        aria-hidden="true"
        className="absolute -left-2 top-32 h-7 w-2 rounded-md border-4 border-black bg-gray-100"
      />

      <span
        aria-hidden="true"
        className="absolute -right-2 top-24 h-13 w-2 rounded-md border-4 border-black bg-gray-100"
      />

      <div className="absolute inset-0 overflow-hidden rounded-[1.75rem] bg-black">
        {children}
      </div>
    </div>
  )
}
