import type { ReactNode } from 'react'
import { Checkbox } from '../design/Checkbox'
import { Icon } from '../design/Icon'
import { Tag } from '../design/Tag'
import { Text } from '../design/Text'
import type { Candidate } from './detect'
import { questions } from './lines'
import { KIND_LABEL, type Note } from './model'
import type { NoteLines } from './useNoteLines'
import type { NoteWords } from './words'

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** The words again, behind the field, with the tagged names marked. It also sizes the line. */
function marked(body: string, people: Candidate[]): ReactNode[] {
  const names = [...new Set(people.flatMap((p) => p.names).filter(Boolean))]
  if (names.length === 0) return [body]
  const re = new RegExp(
    `(?<![\\p{L}\\p{N}])(@?(?:${names.map(escapeRegExp).join('|')}))(?![\\p{L}\\p{N}])`,
    'giu',
  )
  return body.split(re).map((part, i) =>
    // Every second piece is a name, and none of them ever moves.
    // biome-ignore lint/suspicious/noArrayIndexKey: the pieces are redrawn together
    i % 2 ? <mark key={i}>{part}</mark> : part,
  )
}

export function NoteLine(props: {
  line: Note
  editor: NoteLines
  candidates: readonly Candidate[]
  words: NoteWords
  /** Written on an earlier day, and said so under it. */
  from?: string
}) {
  const { line, editor, candidates, words, from } = props
  const people = line.people
    .map((id) => candidates.find((c) => c.id === id))
    .filter((c): c is Candidate => !!c)
  const asked = from ? [] : questions(line.body, line.people, candidates, words)
  const done = line.doneAt !== null
  return (
    <li
      className="fx-line"
      data-depth={from ? 0 : line.depth}
      data-done={done || undefined}
      data-focused={editor.focusId === line.id || undefined}
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: only keeps focus where it is */}
      <div className="fx-line__gut" onMouseDown={(e) => e.preventDefault()}>
        {line.isTask ? (
          <Checkbox
            label={<span className="fx-visually-hidden">Task done</span>}
            checked={done}
            onChange={() => editor.toggleDone(line.id)}
          />
        ) : (
          <span className="fx-line__dot" aria-hidden="true" />
        )}
      </div>
      <div className="fx-line__main">
        <div className="fx-line__wrap">
          <div className="fx-line__mirror" aria-hidden="true">
            {marked(line.body, people)}
            {/* Holds the height of a last, empty row. */}
            {'​'}
          </div>
          <textarea
            ref={editor.fieldRef(line.id)}
            data-line={line.id}
            className="fx-line__field"
            aria-label="Note"
            rows={1}
            maxLength={2000}
            value={line.body}
            enterKeyHint="enter"
            onFocus={() => editor.onFocus(line.id)}
            onBlur={(e) => editor.onBlur(e.relatedTarget)}
            onChange={(e) => editor.onText(line.id, e.target.value, e.target.selectionStart)}
            onSelect={(e) => editor.onCaret(e.currentTarget.value, e.currentTarget.selectionStart)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return
              const el = e.currentTarget
              const atStart = el.selectionStart === 0 && el.selectionEnd === 0
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                // With ⌘ or Ctrl, the line is a task as well.
                if (e.metaKey || e.ctrlKey) editor.pickTask()
                editor.enter(line.id, el.selectionStart, el.selectionEnd)
              } else if (e.key === 'Backspace' && atStart) {
                if (editor.backspace(line.id)) e.preventDefault()
              } else if (e.key === 'Tab') {
                // Tab moves on as usual when there is nothing to indent.
                if (editor.indent(line.id, e.shiftKey ? -1 : 1)) e.preventDefault()
              } else if (e.key === 'Escape') el.blur()
              else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
                const up = e.key === 'ArrowUp'
                if (up ? !atStart : el.selectionStart !== el.value.length) return
                const all = [...document.querySelectorAll<HTMLTextAreaElement>('[data-line]')]
                const next = all[all.indexOf(el) + (up ? -1 : 1)]
                if (!next) return
                e.preventDefault()
                editor.focus(next.dataset.line as string, up ? next.value.length : 0)
              }
            }}
          />
        </div>
        {/* What the line is tagged with. These are only labels, so a stray tap takes nothing off:
            it puts the cursor in the line, and the toolbar is where tags are removed. */}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: the field itself is the way in by keyboard */}
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: the field itself is the way in by keyboard */}
        <div
          className="fx-line__meta"
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => {
            if (editor.focusId === line.id || (e.target as Element).closest('button')) return
            editor.focus(line.id)
          }}
        >
          {line.kind ? <Tag>{KIND_LABEL[line.kind]}</Tag> : null}
          {people.map((p) => (
            <Text key={p.id} as="span" variant="label" tone="graphite">
              {p.label}
            </Text>
          ))}
          {/* Asking is the one thing tapped here: it only ever adds. */}
          {asked.map((p) => (
            <button
              key={p.id}
              type="button"
              className="fx-line__tap"
              aria-label={`Tag ${p.label}`}
              onClick={() => editor.choose(line.id, p.id)}
            >
              <Tag className="fx-line__ask">{p.label}?</Tag>
            </button>
          ))}
          {from ? (
            <Text as="span" variant="label" tone="graphite">
              from {from}
            </Text>
          ) : null}
        </div>
      </div>
      {line.pinned ? (
        <span className="fx-line__pin">
          <Icon name="pin" size="sm" />
          <span className="fx-visually-hidden">Pinned</span>
        </span>
      ) : null}
    </li>
  )
}
