import { Link } from 'react-router-dom'
import { APP_NAME } from '../../lib/constants'
import { cn } from '../../lib/utils'

interface LogoProps {
  to?: string | null
  size?: 'sm' | 'md' | 'lg'
  showWordmark?: boolean
  className?: string
}

const sizeMap = {
  sm: { mark: 'h-6', text: 'text-base' },
  md: { mark: 'h-8', text: 'text-lg' },
  lg: { mark: 'h-10', text: 'text-xl' },
} as const

export function Logo({ to = '/', size = 'md', showWordmark = true, className }: LogoProps) {
  const styles = sizeMap[size]

  const content = (
    <>
      <img
        src="/logo.png"
        alt={APP_NAME}
        className={cn(styles.mark, 'w-auto object-contain')}
        width={256}
        height={256}
      />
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
      className={cn(classes, 'rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus')}
    >
      {!showWordmark ? <span className="sr-only">{APP_NAME} home</span> : null}
      {content}
    </Link>
  )
}