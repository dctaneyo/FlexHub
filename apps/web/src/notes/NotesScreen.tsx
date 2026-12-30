import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../design/Button'
import { Icon } from '../design/Icon'
import { Text } from '../design/Text'
import { useSettings } from '../settings/useSettings'
import { useDesktop } from '../shell/useLayout'
import { useRows } from '../sync/useRows'
import { useDayRoster } from '../team/useDayRoster'
import { type Note, readNotes } from './model'
import { NoteDock } from './NoteDock'
import { NoteLine } from './NoteLine'
import { NoteToolbar } from './NoteToolbar'
import { useCandidates } from './useCandidates'
import { useNoteLines } from './useNoteLines'
import { onNoteLineWanted } from './wanted'
import './notes.css'

const short = (iso: string | null) => {
  if (!iso) return ''
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y as number, (m as number) - 1, d as number)).toLocaleDateString(
    'en-US',
    {
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    },
  )
}

/** Keeps the line being typed clear of the toolbar and the keyboard. */
function useKeepInView(field: HTMLTextAreaElement | undefined, body: string | undefined) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: the line grows as it is typed
  useLayoutEffect(() => {
    if (!field) return
    const see = () => {
      const row = field.closest('li')
      const main = field.closest('.fx-shell__main')
      const dock = document.querySelector('.fx-notedock[data-open]')
      if (!row || !main || !dock) return
      const over = row.getBoundingClientRect().bottom - dock.getBoundingClientRect().top + 8
      if (over > 0) main.scrollBy(0, over)
    }
    // After the toolbar has been placed, and again once the keyboard has risen.
    const frame = requestAnimationFrame(see)
    const view = window.visualViewport
    const risen = () => requestAnimationFrame(see)
    view?.addEventListener('resize', risen)
    return () => {
      cancelAnimationFrame(frame)
      view?.removeEventListener('resize', risen)
    }
  }, [field, body])
}

/**
 * The day's notes as one page: tap and type, Return for the next one. Pinned notes and open tasks
 * from earlier days stay at the top until you are done with them.
 */
export function NotesScreen() {
  const { date, dayId, ready } = useDayRoster()
  const candidates = useCandidates()
  const { settings } = useSettings()
  const words = settings.noteWords
  const noteRows = useRows('notes')
  const dayRows = useRows('days')
  const desktop = useDesktop()
  const notes = useMemo(() => readNotes(noteRows.rows, dayRows.rows), [noteRows.rows, dayRows.rows])
  const editor = useNoteLines({ date, dayId, notes, candidates, words })
  const usable = ready && noteRows.ready && dayRows.ready
  // A new line is wanted: asked for with "N", or waiting for a computer that has just arrived.
  const [wanted, setWanted] = useState<'asked' | 'arrived' | null>(null)
  /** The line given the cursor on arrival: the screen stays at the top until it is typed in. */
  const arrivedAt = useRef<string | null>(null)

  // "N" on a keyboard, from here or any other screen.
  useEffect(() => onNoteLineWanted(() => setWanted('asked')), [])
  // A computer has the cursor ready at the end of the day as soon as the notes are up.
  useEffect(() => {
    if (desktop) setWanted((was) => was ?? 'arrived')
  }, [desktop])
  useEffect(() => {
    if (!wanted || !usable) return
    setWanted(null)
    // Just after this draw, so the line can be drawn and take the cursor in one step.
    queueMicrotask(() => {
      const id = editor.newLine()
      arrivedAt.current = wanted === 'arrived' ? (id ?? null) : null
    })
  }, [wanted, usable, editor])

  const focused = editor.focusedLine
  const held = focused?.id === arrivedAt.current && focused?.body === ''
  useKeepInView(focused && !held ? editor.fieldOf(focused.id) : undefined, focused?.body)

  const count = (items: Note[]) => items.filter((n) => n.body.trim() !== '').length
  const line = (n: Note, from?: string) => (
    <NoteLine
      key={n.id}
      line={n}
      editor={editor}
      candidates={candidates}
      words={words}
      from={from}
    />
  )

  return (
    <div className="fx-team fx-notes">
      {!usable ? (
        <Text tone="graphite" role="status">
          Loading notes
        </Text>
      ) : (
        <div className="fx-notes__lists">
          {editor.carried.length > 0 ? (
            <section className="fx-notes__section" aria-labelledby="carried-h">
              <Text as="h2" variant="title3" id="carried-h">
                Still open <span className="fx-notes__count">{count(editor.carried)}</span>
              </Text>
              <div className="fx-notes__page">
                <ul className="fx-notes__list">
                  {editor.carried.map((n) => line(n, short(n.date)))}
                </ul>
              </div>
            </section>
          ) : null}
          <section className="fx-notes__section" aria-labelledby="today-h">
            <Text as="h2" variant="title3" id="today-h">
              This day <span className="fx-notes__count">{count(editor.today)}</span>
            </Text>
            <div className="fx-notes__page">
              <ul className="fx-notes__list">{editor.today.map((n) => line(n))}</ul>
              {/* The space under the last line: tap it and type. */}
              <button
                type="button"
                className="fx-notes__more"
                onMouseDown={(e) => e.preventDefault()}
                onClick={editor.newLine}
              >
                {focused ? (
                  <span className="fx-visually-hidden">New line</span>
                ) : desktop ? (
                  'Click here and type…'
                ) : (
                  'Tap here and type…'
                )}
              </button>
            </div>
          </section>
        </div>
      )}
      {usable && (focused || !desktop) ? (
        <NoteDock open={!!focused}>
          {focused ? (
            <NoteToolbar editor={editor} candidates={candidates} />
          ) : (
            <Button variant="secondary" className="fx-notedock__open" onClick={editor.newLine}>
              <span className="fx-notedock__words">Write a note</span>
              <Icon name="plus" size="sm" />
            </Button>
          )}
        </NoteDock>
      ) : null}
    </div>
  )
}
