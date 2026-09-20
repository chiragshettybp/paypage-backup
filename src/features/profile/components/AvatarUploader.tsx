import { useRef, useState } from 'react'
import { Avatar, Button, toast } from '@heroui/react'
import { Camera, Trash2 } from 'lucide-react'
import { AVATAR_ACCEPTED_TYPES, AVATAR_MAX_BYTES } from '../../../lib/constants'
import { errorMessage } from '../../../lib/validators'
import { initials } from '../../../lib/utils'
import { useRemoveAvatar, useUploadAvatar } from '../hooks/useProfileMutations'

interface AvatarUploaderProps {
  avatarUrl: string | null
  name: string
}

export function AvatarUploader({ avatarUrl, name }: AvatarUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [localError, setLocalError] = useState<string | null>(null)
  const upload = useUploadAvatar()
  const remove = useRemoveAvatar()
  const busy = upload.isPending || remove.isPending

  const handleFile = async (file: File | undefined) => {
    if (!file) return
    setLocalError(null)

    if (!AVATAR_ACCEPTED_TYPES.includes(file.type as (typeof AVATAR_ACCEPTED_TYPES)[number])) {
      setLocalError('Use a PNG, JPG, WEBP or GIF image.')
      return
    }
    if (file.size > AVATAR_MAX_BYTES) {
      setLocalError('Image must be 5 MB or smaller.')
      return
    }

    const objectUrl = URL.createObjectURL(file)
    setPreview(objectUrl)
    try {
      await upload.mutateAsync(file)
      toast.success('Profile photo updated.')
    } catch (error) {
      toast.danger(errorMessage(error))
    } finally {
      URL.revokeObjectURL(objectUrl)
      setPreview(null)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const handleRemove = async () => {
    setLocalError(null)
    try {
      await remove.mutateAsync()
      toast.success('Profile photo removed.')
    } catch (error) {
      toast.danger(errorMessage(error))
    }
  }

  const shown = preview ?? avatarUrl

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <Avatar size="lg" color="accent" className="size-20">
        {shown ? <Avatar.Image src={shown} alt="" /> : null}
        <Avatar.Fallback>{initials(name || 'PayPage')}</Avatar.Fallback>
      </Avatar>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept={AVATAR_ACCEPTED_TYPES.join(',')}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(event) => handleFile(event.target.files?.[0])}
          />
          <Button
            variant="secondary"
            size="md"
            className="min-h-11"
            isPending={upload.isPending}
            isDisabled={busy}
            onPress={() => inputRef.current?.click()}
          >
            <Camera className="size-4" aria-hidden="true" />
            {avatarUrl ? 'Change photo' : 'Upload photo'}
          </Button>
          {avatarUrl && !preview ? (
            <Button
              variant="tertiary"
              size="md"
              isPending={remove.isPending}
              isDisabled={busy}
              onPress={handleRemove}
              className="min-h-11 text-danger"
            >
              <Trash2 className="size-4" aria-hidden="true" />
              Remove
            </Button>
          ) : null}
        </div>
        <p className="text-xs text-muted">PNG, JPG, WEBP or GIF. Up to 5 MB.</p>
        {localError ? (
          <p role="alert" className="text-xs text-danger">
            {localError}
          </p>
        ) : null}
      </div>
    </div>
  )
}
