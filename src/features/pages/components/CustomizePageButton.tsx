import { useNavigate } from 'react-router-dom'
import { Button } from '@heroui/react'
import { Paintbrush } from 'lucide-react'
import type { PageEntityType } from '../../../lib/types'

interface CustomizePageButtonProps {
  entityType: PageEntityType
  entityId: string
  size?: 'sm' | 'md'
  className?: string
  label?: string
}

/**
 * The single entry point into Page Studio for a product or session. Placed in
 * the create/edit flows so a creator can move straight from the item's details
 * to designing its public page.
 */
export function CustomizePageButton({
  entityType,
  entityId,
  size = 'md',
  className,
  label = 'Customize page',
}: CustomizePageButtonProps) {
  const navigate = useNavigate()
  return (
    <Button
      variant="secondary"
      size={size}
      className={className ?? 'min-h-11'}
      onPress={() => navigate(`/pages/${entityType}/${entityId}`)}
    >
      <Paintbrush className="size-4" aria-hidden="true" />
      {label}
    </Button>
  )
}
