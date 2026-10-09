import { downloadCsv, rowsToCsv, type CsvColumn } from '../../../lib/csv'
import { useAdminPin } from '../pin/context/AdminPinProvider'

export interface AdminCsvExportInput<TRow> {
  filename: string
  rows: readonly TRow[]
  columns: readonly CsvColumn<TRow>[]
}

export function useAdminCsvExport<TRow>() {
  const pin = useAdminPin()

  return {
    hasAccess: pin.sessionVerified,
    export({ filename, rows, columns }: AdminCsvExportInput<TRow>): void {
      void (async () => {
        try {
          await pin.waitForUnlock()
        } catch {
          return // dismissed — silent cancel
        }
        downloadCsv(filename, rowsToCsv(rows, columns))
      })()
    },
  }
}