import { useEffect, useMemo, useState } from 'react'
import { Button } from '../design/Button'
import { Checkbox } from '../design/Checkbox'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Text } from '../design/Text'
import { OWNED_CENTER } from '../team/centers'
import type { Member } from '../team/roster'
import { buildSections, printChoices } from './model'

// The PDF maker is large, so it is fetched when the grid is printed, not when the app opens.
const pdf = () => import('./pdf')

const longDate = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  return new Date(y, m - 1, d).toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })
}
/**
 * Chooses what goes on the printed grid, work center by work center and down to the sub-centers,
 * and makes the PDF. What is left off gives the rest more room, and the type grows to use it.
 */
export function PrintSheet(props: {
  date: string
  members: readonly Member[]
  /** The list of work centers, in order. */
  centers: readonly string[]
  /** What is left off, remembered between days. */
  hidden: readonly string[]
  onHiddenChange: (hidden: string[]) => void
  onClose: () => void
}) {
  const hidden = useMemo(() => new Set(props.hidden), [props.hidden])
  const choices = useMemo(
    () => printChoices(props.members, props.centers),
    [props.members, props.centers],
  )
  const sections = useMemo(
    () => buildSections(props.members, props.centers, hidden),
    [props.members, props.centers, hidden],
  )
  const people = sections.reduce((n, s) => n + s.count, 0)
  const calledOut = sections.reduce(
    (n, s) => n + s.groups.reduce((m, g) => m + g.entries.filter((e) => e.callOut).length, 0),
    0,
  )
  const [font, setFont] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    let current = true
    void pdf()
      .then(({ previewGrid }) => previewGrid(sections))
      .then((size) => current && setFont(size))
    return () => {
      current = false
    }
  }, [sections])
  const set = (keys: readonly string[], shown: boolean) => {
    const next = new Set(hidden)
    for (const key of keys) {
      if (shown) next.delete(key)
      else next.add(key)
    }
    props.onHiddenChange([...next])
  }
  const allKeys = choices.flatMap((c) => c.leaves.map((l) => l.key))
  const download = async () => {
    setBusy(true)
    setError('')
    try {
      const { makeGridPdf } = await pdf()
      const { bytes } = await makeGridPdf({ dateText: longDate(props.date), sections })
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: 'application/pdf' }))
      const link = document.createElement('a')
      link.href = url
      link.download = `Team-Grid-${props.date}.pdf`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch {
      setError('The PDF could not be made. Try again.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet
      open
      title="Print the grid"
      onClose={props.onClose}
      footer={
        <Button
          variant="primary"
          disabled={busy || people + calledOut === 0}
          onClick={() => void download()}
        >
          {busy ? 'Making the PDF' : 'Download PDF'}
        </Button>
      }
    >
      <Stack gap="4">
        <Text tone="graphite">
          One letter page, portrait. Turn off the work centers you do not need and the rest get more
          room and larger type. People who called out are struck through, with C/O.
        </Text>
        <div className="fx-print__quick">
          <Button onClick={() => set(allKeys, true)}>All</Button>
          <Button
            onClick={() => {
              // One change, so the second half does not undo the first.
              const mine = new Set(
                choices.find((c) => c.center === OWNED_CENTER)?.leaves.map((l) => l.key) ?? [],
              )
              const next = new Set(hidden)
              for (const key of allKeys) {
                if (mine.has(key)) next.delete(key)
                else next.add(key)
              }
              props.onHiddenChange([...next])
            }}
          >
            Fulfillment only
          </Button>
        </div>
        <ul className="fx-print__list">
          {choices.map((choice) => {
            const keys = choice.leaves.map((l) => l.key)
            const on = keys.filter((k) => !hidden.has(k)).length
            return (
              <li key={choice.center} className="fx-print__center" aria-label={choice.center}>
                <Checkbox
                  label={
                    <span className="fx-print__label">
                      <Text as="span" variant="lead">
                        {choice.center}
                      </Text>
                      <Text as="span" variant="label" tone="graphite" data>
                        {choice.count}
                      </Text>
                    </span>
                  }
                  checked={on === 0 ? false : on === keys.length ? true : 'mixed'}
                  onChange={(next) => set(keys, next)}
                />
                {choice.leaves.length > 1 ||
                (choice.leaves[0] && choice.leaves[0].key !== choice.center) ? (
                  <ul className="fx-print__subs">
                    {choice.leaves.map((leaf) => (
                      <li key={leaf.key}>
                        <Checkbox
                          label={
                            <span className="fx-print__label">
                              <Text as="span">
                                {leaf.key === choice.center
                                  ? `${choice.center}, no sub-center`
                                  : leaf.label}
                              </Text>
                              <Text as="span" variant="label" tone="graphite" data>
                                {leaf.count}
                              </Text>
                            </span>
                          }
                          checked={!hidden.has(leaf.key)}
                          onChange={(next) => set([leaf.key], next)}
                        />
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            )
          })}
        </ul>
        <Text role="status" variant="label" tone="graphite">
          {people + calledOut === 0
            ? 'Nothing is selected.'
            : `${people} ${people === 1 ? 'person' : 'people'} on the page${calledOut > 0 ? `, ${calledOut} called out` : ''}${font === null ? '' : `, type about ${font.toFixed(1)} pt`}.`}
        </Text>
        {error ? (
          <Text role="alert" className="fx-schedule__warning">
            {error}
          </Text>
        ) : null}
      </Stack>
    </Sheet>
  )
}
