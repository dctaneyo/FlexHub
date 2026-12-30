import { useState } from 'react'
import { Button } from '../design/Button'
import { Text } from '../design/Text'
import { TextField } from '../design/TextField'
import {
  MAX_WORD_LENGTH,
  NOTE_TAGS,
  type NoteTag,
  type NoteWords,
  TAG_LABEL,
  tidyWord,
  USUAL_WORDS,
} from '../notes/words'
import '../team/team.css'

/** The words and phrases that tag a line of notes: each can be removed, and new ones added. */
export function NoteKeywords(props: { words: NoteWords; onSave: (words: NoteWords) => void }) {
  return (
    <section className="fx-settings__section" aria-label="Note keywords">
      <Text as="h2" variant="title3">
        Note keywords
      </Text>
      <Text tone="graphite" variant="label">
        A line with one of these gets the tag. Whole words or phrases, any capitals. Notes already
        written don’t change.
      </Text>
      {NOTE_TAGS.map((tag) => (
        <Words
          key={tag}
          tag={tag}
          list={props.words[tag]}
          onChange={(list) => props.onSave({ ...props.words, [tag]: list })}
        />
      ))}
      <div>
        <Button
          variant="quiet"
          className="fx-text-button"
          onClick={() => props.onSave(USUAL_WORDS)}
        >
          Put back the usual words
        </Button>
      </div>
    </section>
  )
}

function Words(props: { tag: NoteTag; list: string[]; onChange: (list: string[]) => void }) {
  const [typed, setTyped] = useState('')
  const name = TAG_LABEL[props.tag]
  return (
    <div className="fx-settings__words">
      <Text as="h3" variant="label">
        {name}
      </Text>
      {props.list.length === 0 ? (
        <Text tone="graphite" variant="label">
          None yet
        </Text>
      ) : (
        <ul>
          {props.list.map((word) => (
            <li key={word}>
              <button
                type="button"
                className="fx-chip"
                aria-label={`Remove ${word} from ${name}`}
                onClick={() => props.onChange(props.list.filter((w) => w !== word))}
              >
                <span>{word}</span>
                <span aria-hidden="true">×</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          const word = tidyWord(typed)
          if (!word) return
          if (!props.list.includes(word)) props.onChange([...props.list, word])
          setTyped('')
        }}
      >
        <TextField
          label={`New ${name} word`}
          value={typed}
          onChange={setTyped}
          maxLength={MAX_WORD_LENGTH}
          autoComplete="off"
          autoCapitalize="none"
        />
        <Button type="submit" aria-label={`Add ${name} word`} disabled={tidyWord(typed) === ''}>
          Add
        </Button>
      </form>
    </div>
  )
}
