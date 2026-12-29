import { useState } from 'react'
import { Button } from '../design/Button'
import { Sheet } from '../design/Sheet'
import { Stack } from '../design/Stack'
import { Text } from '../design/Text'
import { TextField } from '../design/TextField'
import { leafName, SEPARATOR } from '../team/centers'
import { MAX_SHORT_LENGTH } from '../team/support'

/**
 * A list of names in Settings, such as the work centers or the tasks: each one can be given a short
 * name for the sash on a Floor tile, and removed; a new one is typed at the bottom.
 */
export function NameList(props: {
  title: string
  note: string
  names: readonly string[]
  /** Names that can never be removed, such as Fulfillment. */
  fixed?: readonly string[]
  shortNames: Readonly<Record<string, string>>
  onShortName: (name: string, short: string) => void
  onRemove: (name: string) => void
  addLabel: string
  addButton: string
  /** Adds what was typed, or says why not. */
  onAdd: (typed: string) => string | null
}) {
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | undefined>()
  const [editing, setEditing] = useState<string | null>(null)
  return (
    <section className="fx-settings__section" aria-label={props.title}>
      <Text as="h2" variant="title3">
        {props.title}
      </Text>
      <Text tone="graphite" variant="label">
        {props.note}
      </Text>
      <ul className="fx-settings__centers">
        {props.names.map((name) => {
          const sub = name.includes(SEPARATOR)
          const short = props.shortNames[name]
          const fixed = props.fixed?.includes(name)
          return (
            <li key={name} className="fx-settings__center">
              {fixed ? (
                <span>{name}</span>
              ) : (
                <button
                  type="button"
                  className="fx-settings__name"
                  data-sub={sub ? 'true' : undefined}
                  aria-label={`${name}${short ? `, short name ${short}` : ''}. Change short name`}
                  onClick={() => setEditing(name)}
                >
                  <span>{sub ? leafName(name) : name}</span>
                  {short ? <span className="fx-settings__short">{short}</span> : null}
                </button>
              )}
              {fixed ? null : (
                <Button
                  variant="quiet"
                  className="fx-text-button"
                  aria-label={`Remove ${name}`}
                  onClick={() => props.onRemove(name)}
                >
                  Remove
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      <form
        className="fx-settings__add"
        onSubmit={(e) => {
          e.preventDefault()
          const why = props.onAdd(typed)
          if (why) return setError(why)
          setTyped('')
          setError(undefined)
        }}
      >
        <TextField
          label={props.addLabel}
          value={typed}
          onChange={(v) => {
            setTyped(v)
            setError(undefined)
          }}
          error={error}
          autoComplete="off"
          autoCapitalize="words"
        />
        <Button type="submit" disabled={typed.trim() === ''}>
          {props.addButton}
        </Button>
      </form>
      {editing ? (
        <ShortNameSheet
          name={editing}
          current={props.shortNames[editing] ?? ''}
          onClose={() => setEditing(null)}
          onSave={(short) => {
            props.onShortName(editing, short)
            setEditing(null)
          }}
        />
      ) : null}
    </section>
  )
}

/** Sets the short name a tile's sash shows. Empty goes back to the name itself. */
function ShortNameSheet(props: {
  name: string
  current: string
  onClose: () => void
  onSave: (short: string) => void
}) {
  const [value, setValue] = useState(props.current)
  const trimmed = value.trim()
  return (
    <Sheet
      open
      title="Short name"
      onClose={props.onClose}
      footer={
        <Button
          variant="primary"
          disabled={trimmed === props.current}
          onClick={() => props.onSave(trimmed)}
        >
          Save
        </Button>
      }
    >
      <Stack gap="3">
        <Text>{props.name}</Text>
        <TextField
          label="Short name"
          hint={`Shown on the tile's sash. Up to ${MAX_SHORT_LENGTH} letters; empty uses "${leafName(props.name)}".`}
          value={value}
          onChange={(v) => setValue(v.slice(0, MAX_SHORT_LENGTH))}
          autoComplete="off"
          autoCapitalize="characters"
        />
      </Stack>
    </Sheet>
  )
}
