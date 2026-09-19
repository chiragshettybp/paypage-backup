import { Link } from 'react-router-dom'
import { Link2 } from 'lucide-react'
import { APP_NAME } from '../../lib/constants'
import { cn } from '../../lib/utils'

interface LogoProps {
  to?: string | null
  size?: 'sm' | 'md' | 'lg'
  showWordmark?: boolean
  className?: string
}

const sizeMap = {
  sm: { box: 'size-7 rounded-lg', icon: 'size-4', text: 'text-base' },
  md: { box: 'size-9 rounded-xl', icon: 'size-5', text: 'text-lg' },
  lg: { box: 'size-12 rounded-2xl', icon: 'size-7', text: 'text-2xl' },
} as const

export function Logo({ to = '/', size = 'md', showWordmark = true, className }: LogoProps) {
  const styles = sizeMap[size]

  const content = (
    <>
      <span
        className={cn(
          'inline-flex items-center justify-center bg-accent text-accent-foreground shadow-sm',
          styles.box,
        )}
        aria-hidden="true"
      >
        <Link2 className={styles.icon} />
      </span>
      {showWordmark ? (
        <span className={cn('font-bold tracking-tight text-foreground', styles.text)}>{APP_NAME}</span>
      ) : null}
    </>
  )

  const classes = cn('inline-flex items-center gap-2', className)

  if (to === null) {
    return <span className={classes}>{content}</span>
  }

  return (
    <Link
      to={to}
      className={cn(classes, 'rounded-xl focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2')}
    >
      {!showWordmark ? <span className="sr-only">{APP_NAME} home</span> : null}
      {content}
    </Link>
  )
}
