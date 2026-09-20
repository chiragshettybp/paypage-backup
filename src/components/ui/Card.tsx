import type { ElementType, ReactNode } from 'react'
import { cn } from '../../lib/utils'

export type CardPadding = 'none' | 'sm' | 'md' | 'lg'

const paddingMap: Record<CardPadding, string> = {
  none: '',
  sm: 'p-4',
  md: 'p-4 sm:p-6',
  lg: 'p-6 sm:p-8',
}

interface CardProps {
  as?: ElementType
  padding?: CardPadding
  hover?: boolean
  className?: string
  children: ReactNode
}

/**
 * Single surface language for the app.
 * 16px radius · 1px border · sm shadow · 8px-system padding.
 * Use `hover` only for clickable cards — it adds the restrained lift.
 */
export function Card({ as: Tag = 'div', padding = 'md', hover = false, className, children }: CardProps) {
  return (
    <Tag className={cn('card', hover && 'card-hover', paddingMap[padding], className)}>
      {children}
    </Tag>
  )
}
