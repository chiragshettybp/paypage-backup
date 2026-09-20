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

export function resolveIcon(name: string | null | undefined): LucideIcon {
  const key = (name ?? '').trim().toLowerCase().replace(/[^a-z]/g, '')
  return ICON_MAP[key] ?? Sparkles
}

interface StorefrontIconProps {
  name: string | null | undefined
  className?: string
  strokeWidth?: number
}

export function StorefrontIcon({ name, className, strokeWidth = 1.75 }: StorefrontIconProps) {
  const Icon = resolveIcon(name)
  return <Icon className={cn('h-5 w-5 shrink-0', className)} strokeWidth={strokeWidth} aria-hidden="true" />
}