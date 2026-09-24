import { useEffect, useRef } from 'react'
import { useSearchParams } from 'react-router-dom'
import {
  parseBucket,
  reportPresetKeyForRange,
  reportPresetRange,
  resolveReportRange,
  type ReportPreset,
  type ReportRange,
} from '../lib/period'

export interface ReportPeriodControls {
  range: ReportRange
  bucket: 'day' | 'week' | 'month'
  error: string | null
  activePreset: ReportPreset['key'] | null
  applyPreset: (preset: ReportPreset['key']) => void
  setRange: (from: string, to: string) => void
  setBucket: (bucket: 'day' | 'week' | 'month') => void
}

export function useReportPeriod(): ReportPeriodControls {
  const [searchParams, setSearchParams] = useSearchParams()
  const fromRaw = searchParams.get('from')
  const toRaw = searchParams.get('to')

  const { range, error } = resolveReportRange(fromRaw, toRaw)
  const activePreset = reportPresetKeyForRange(range)
  const bucket = parseBucket(searchParams.get('bucket'))

  const initialised = useRef(false)
  useEffect(() => {
    if (initialised.current) return
    initialised.current = true
    if (fromRaw === null && toRaw === null) {
      const next = reportPresetRange('30d')
      const params = new URLSearchParams(searchParams)
      params.set('from', next.from)
      params.set('to', next.to)
      setSearchParams(params, { replace: true })
    }
  }, [fromRaw, toRaw, setSearchParams, searchParams, range.from, range.to])

  const applyPreset = (preset: ReportPreset['key']): void => {
    const next = reportPresetRange(preset)
    const params = new URLSearchParams(searchParams)
    params.set('from', next.from)
    params.set('to', next.to)
    setSearchParams(params)
  }

  const setRange = (from: string, to: string): void => {
    const params = new URLSearchParams(searchParams)
    if (/^\d{4}-\d{2}-\d{2}$/.test(from)) params.set('from', from)
    else params.delete('from')
    if (/^\d{4}-\d{2}-\d{2}$/.test(to)) params.set('to', to)
    else params.delete('to')
    if (bucket) params.set('bucket', bucket)
    setSearchParams(params)
  }

  const setBucket = (next: 'day' | 'week' | 'month'): void => {
    const params = new URLSearchParams(searchParams)
    params.set('bucket', next)
    if (range.from) params.set('from', range.from)
    if (range.to) params.set('to', range.to)
    setSearchParams(params)
  }

  return { range, bucket, error, activePreset, applyPreset, setRange, setBucket }
}