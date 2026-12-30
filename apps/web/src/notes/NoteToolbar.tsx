import { Button } from '../design/Button'
import { IconButton } from '../design/IconButton'
import { type Candidate, detectNote, suggest } from './detect'
import { KIND_LABEL, type NoteKind } from './model'
import type { NoteLines } from './useNoteLines'
import type { NoteWords } from './words'
import '../team/team.css'

const KINDS: readonly NoteKind[] = ['recognition', 'coaching', 'training']

/** Above the keyboard while a line has the cursor: its tags, and what can be done to it. */
export function NoteToolbar(props: {
  editor: NoteLines
  candidates: readonly Candidate[]
  words: NoteWords
}) {
  const { editor, candidates, words } = props
  const line = editor.focusedLine
  if (!line) return null
  const chip = (key: string, label: string, pressed: boolean, onClick: () => void) => (
    <button key={key} type="button" className="fx-chip" aria-pressed={pressed} onClick={onClick}>
      {label}
    </button>
  )
  const tagged = candidates.filter((c) => line.people.includes(c.id))
  // Named in the words but not tagged, such as one taken off: a tap puts them back.
  const named = detectNote(line.body, candidates, words).settled.filter(
    (c) => !line.people.includes(c.id),
  )
  return (
    // Tapping here must not take the cursor, so the keyboard stays up.
    // biome-ignore lint/a11y/noStaticElementInteractions: only keeps focus where it is
    <div className="fx-notebar" onMouseDown={(e) => e.preventDefault()}>
      <div className="fx-notebar__chips" role="group" aria-label="Tags">
        {editor.at === null ? (
          <>
            {KINDS.map((k) =>
              chip(k, KIND_LABEL[k], line.kind === k, () => editor.toolbar.kind(k)),
            )}
            {chip('pin', 'Pin', line.pinned, editor.toolbar.pin)}
          </>
        ) : (
          suggest(editor.at, candidates).map((c) =>
            chip(c.id, `@${c.label}`, false, () => editor.toolbar.mention(c)),
          )
        )}
      </div>
      {editor.at === null && tagged.length + named.length > 0 ? (
        <div className="fx-notebar__chips" role="group" aria-label="People">
          {tagged.map((c) => (
            <button
              key={c.id}
              type="button"
              className="fx-chip"
              aria-pressed="true"
              aria-label={`Remove ${c.label}`}
              onClick={() => editor.toolbar.removePerson(c.id)}
            >
              {c.label} <span aria-hidden="true">×</span>
            </button>
          ))}
          {named.map((c) => (
            <button
              key={c.id}
              type="button"
              className="fx-chip"
              aria-pressed="false"
              aria-label={`Tag ${c.label}`}
              onClick={() => editor.toolbar.addPerson(c.id)}
            >
              <span aria-hidden="true">+</span> {c.label}
            </button>
          ))}
        </div>
      ) : null}
      <div className="fx-notebar__row">
        <div className="fx-glass-group" role="group" aria-label="Line">
          <IconButton
            icon="checkbox"
            label="Task"
            aria-pressed={line.isTask}
            onClick={editor.toolbar.task}
          />
          <IconButton icon="outdent" label="Outdent" onClick={() => editor.toolbar.indent(-1)} />
          <IconButton icon="indent" label="Indent" onClick={() => editor.toolbar.indent(1)} />
          <IconButton icon="mention" label="Mention someone" onClick={editor.toolbar.at} />
        </div>
        <Button variant="quiet" className="fx-text-button" onClick={editor.toolbar.remove}>
          Delete
        </Button>
        <Button className="fx-notebar__done" onClick={editor.toolbar.done}>
          Done
        </Button>
      </div>
    </div>
  )
}
