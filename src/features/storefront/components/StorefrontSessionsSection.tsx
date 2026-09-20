import type { StorefrontSession } from '../../../lib/types'
import { StorefrontSessionCard } from './StorefrontSessionCard'

interface StorefrontSessionsSectionProps {
  username: string
  sessions: StorefrontSession[]
  rating: number | null
  interactive?: boolean
  hidden?: boolean
}

export function StorefrontSessionsSection({
  username,
  sessions,
  rating,
  interactive = true,
  hidden = false,
}: StorefrontSessionsSectionProps) {
  if (hidden || sessions.length === 0) return null

  return (
    <section className="space-y-3 pt-1" data-purpose="offerings-list">
      {sessions.map((session) => (
        <StorefrontSessionCard
          key={session.id}
          username={username}
          session={session}
          rating={rating}
          interactive={interactive}
        />
      ))}
    </section>
  )
}