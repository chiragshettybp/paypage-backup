import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import { isValidDateString } from '../../../../lib/listUrlState'
import {
  presetKeyForRange,
  presetRange,
  resolveOverviewRange,
  type OverviewPreset,
  type OverviewRange,
} from '../lib/period'

export interface AdminPeriodControls {
  range: OverviewRange
  error: string | null
  activePreset: OverviewPreset['key'] | null
  applyPreset: (preset: OverviewPreset['key']) => void
  setRange: (from: string, to: string) => void
}

export function useAdminOverviewPeriod(): AdminPeriodControls {
  const [searchParams, setSearchParams] = useSearchParams()
  const fromRaw = searchParams.get('from')
  const toRaw = searchParams.get('to')

  const { range, error } = resolveOverviewRange(fromRaw, toRaw)
  const activePreset = presetKeyForRange(range)

  const initialised = useRef(false)
  useEffect(() => {
    if (initialised.current) return
    initialised.current = true
    if (fromRaw === null && toRaw === null) {
      const next = presetRange('30d')
      setSearchParams(
        { from: next.from, to: next.to },
        { replace: true },
      )
    }
  }, [fromRaw, toRaw, setSearchParams, range.from, range.to])

  const applyPreset = (preset: OverviewPreset['key']): void => {
    const next = presetRange(preset)
    setSearchParams({ from: next.from, to: next.to })
  }

  const setRange = (from: string, to: string): void => {
    const next: Record<string, string> = {}
    if (isValidDateString(from)) next.from = from
    if (isValidDateString(to)) next.to = to
    setSearchParams(next)
  }

  return { range, error, activePreset, applyPreset, setRange }
}