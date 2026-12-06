/** What the server returns after reading a photo of the daily grid. Times are minutes from midnight. */
export interface ImportRow {
  group: string
  gridName: string
  employeeId: string
  badges: string[]
  isTl: boolean
  startMin: number
  endMin: number
  /** Things that look wrong. A row with warnings is shown for review rather than trusted. */
  warnings: string[]
}
export interface ImportResult {
  gridDate: string | null
  rows: ImportRow[]
  /** Problems with the photo set as a whole, such as a row count that does not match. */
  notes: string[]
}
