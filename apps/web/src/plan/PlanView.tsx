import { useEffect, useState } from 'react'
import { Button } from '../design/Button'
import { Stack } from '../design/Stack'
import { Text } from '../design/Text'
import { TextField } from '../design/TextField'
import { formatPlanDate, type PlanData } from './data'

export interface PlanViewProps {
  data: PlanData
  onForecast: (opu: string, sfs: string) => void
}

/** Whether this device can hand a PDF file to its share sheet. */
function canShareFiles(): boolean {
  try {
    return (
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [new File(['x'], 'plan.pdf', { type: 'application/pdf' })] })
    )
  } catch {
    return false
  }
}

async function makePdf(data: PlanData): Promise<Blob> {
  // The PDF code is only needed here, so it loads when someone asks for the PDF.
  const { fillPlan, TEMPLATE_URL } = await import('./pdf')
  const response = await fetch(TEMPLATE_URL)
  if (!response.ok) throw new Error('The plan template could not be loaded.')
  const bytes = await fillPlan(new Uint8Array(await response.arrayBuffer()), data)
  return new Blob([bytes as BlobPart], { type: 'application/pdf' })
}

/** The Daily Plan as it will print: type the forecast, check the table, then download the PDF. */
export function PlanView({ data, onForecast }: PlanViewProps) {
  const [opu, setOpu] = useState(data.forecastOpu)
  const [sfs, setSfs] = useState(data.forecastSfs)
  const [busy, setBusy] = useState<'download' | 'open' | 'share' | null>(null)
  const [error, setError] = useState('')
  // A change made on another device, or moving to another day, replaces what is typed here.
  useEffect(() => {
    setOpu(data.forecastOpu)
    setSfs(data.forecastSfs)
  }, [data.forecastOpu, data.forecastSfs])

  const save = () => {
    if (opu !== data.forecastOpu || sfs !== data.forecastSfs) onForecast(opu.trim(), sfs.trim())
  }
  const run = async (kind: 'download' | 'open' | 'share') => {
    setBusy(kind)
    setError('')
    try {
      const blob = await makePdf({ ...data, forecastOpu: opu.trim(), forecastSfs: sfs.trim() })
      const filename = `Target-2410-Daily-Plan-${data.date}.pdf`
      if (kind === 'share') {
        // The phone's own share sheet: print, AirDrop, message, save to Files.
        await navigator.share({
          files: [new File([blob], filename, { type: 'application/pdf' })],
          title: `Daily Plan, ${formatPlanDate(data.date)}`,
        })
        return
      }
      const url = URL.createObjectURL(blob)
      if (kind === 'open') {
        window.open(url, '_blank', 'noopener')
      } else {
        const link = document.createElement('a')
        link.href = url
        link.download = filename
        link.click()
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (error) {
      // Closing the share sheet without choosing anything is not a failure.
      if (error instanceof DOMException && error.name === 'AbortError') return
      setError('The PDF could not be made. Try again.')
    } finally {
      setBusy(null)
    }
  }

  return (
    <Stack gap="4">
      <div className="fx-plan__forecast">
        <TextField
          label="Forecast OPU"
          value={opu}
          onChange={setOpu}
          onBlur={save}
          inputMode="numeric"
          autoComplete="off"
        />
        <TextField
          label="Forecast SFS"
          value={sfs}
          onChange={setSfs}
          onBlur={save}
          inputMode="numeric"
          autoComplete="off"
        />
      </div>
      <div className="fx-plan__actions">
        <Button variant="primary" disabled={busy !== null} onClick={() => void run('download')}>
          {busy === 'download' ? 'Making the PDF' : 'Download PDF'}
        </Button>
        <Button disabled={busy !== null} onClick={() => void run('open')}>
          Open PDF
        </Button>
        {canShareFiles() ? (
          <Button disabled={busy !== null} onClick={() => void run('share')}>
            {busy === 'share' ? 'Making the PDF' : 'Share'}
          </Button>
        ) : null}
      </div>
      {error ? (
        <Text role="alert" className="fx-schedule__warning">
          {error}
        </Text>
      ) : null}

      <Text as="h3" variant="title3">
        Daily Plan, {formatPlanDate(data.date)}
      </Text>
      <table className="fx-plan__table">
        <caption className="fx-plan__caption">
          {data.rows.length} team members
          {data.rows.length > 60 ? ', continues on a second page' : ''}. Shift length counts the
          meal.
        </caption>
        <thead>
          <tr>
            <th scope="col">Name</th>
            <th scope="col">Shift</th>
            <th scope="col">Break</th>
            <th scope="col">Meal</th>
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: two people can share a name and shift
            <tr key={i}>
              <th scope="row">{row.name}</th>
              <td>
                {row.shift} ({row.length} hrs)
              </td>
              <td>{row.break}</td>
              <td>{row.meal}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {data.spikes.length > 0 ? (
        <Text data>Spikes: {data.spikes.map((s) => `${s.time} ${s.delta}`).join(', ')}</Text>
      ) : null}
      {data.callOuts.length > 0 ? <Text>Call-outs: {data.callOuts.join(', ')}</Text> : null}
      {data.sfs.length > 0 ? <Text>SFS team: {data.sfs.join(', ')}</Text> : null}
      {data.training.length > 0 ? <Text>Workday training: {data.training.join(', ')}</Text> : null}
      {data.selfScheduled > 0 ? (
        <Text tone="graphite" variant="label">
          Not on the sheet: {data.selfScheduled} who schedule their own breaks and meals.
        </Text>
      ) : null}
    </Stack>
  )
}
