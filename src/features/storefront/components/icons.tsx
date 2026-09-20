import {
  Award,
  BadgeCheck,
  BookOpen,
  Bot,
  Coffee,
  Compass,
  FileText,
  Flame,
  Globe,
  GraduationCap,
  Heart,
  Music,
  Puzzle,
  Rocket,
  Shield,
  Sparkles,
  Star,
  Trophy,
  Users,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '../../../lib/utils'

const ICON_MAP: Record<string, LucideIcon> = {
  award: Award,
  badgecheck: BadgeCheck,
  book: BookOpen,
  bot: Bot,
  coffee: Coffee,
  compass: Compass,
  file: FileText,
  flame: Flame,
  globe: Globe,
  graduation: GraduationCap,
  heart: Heart,
  music: Music,
  puzzle: Puzzle,
  rocket: Rocket,
  shield: Shield,
  sparkle: Sparkles,
  star: Star,
  trophy: Trophy,
  users: Users,
  zap: Zap,
}

// React's `static-components` rule requires resolving the icon via a stable
// property lookup. The map lives at module scope and never creates components
// during render, so this is safe.
const STATIC_FALLBACK = Sparkles

interface StorefrontIconProps {
  name: string | null | undefined
  className?: string
  strokeWidth?: number
}

export function StorefrontIcon({ name, className, strokeWidth = 1.75 }: StorefrontIconProps) {
  const key = (name ?? '').trim().toLowerCase().replace(/[^a-z]/g, '')
  const Icon = ICON_MAP[key] ?? STATIC_FALLBACK
  return <Icon className={cn('h-5 w-5 shrink-0', className)} strokeWidth={strokeWidth} aria-hidden="true" />
}
