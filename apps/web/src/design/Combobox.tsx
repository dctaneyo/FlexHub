import { useMemo, useRef, useState } from 'react'
import { type FilterableOption, filterOptions } from './filterOptions'
import { OptionList } from './OptionList'
import { PickerTrigger } from './PickerTrigger'
import { SearchBox } from './SearchBox'
import { Sheet } from './Sheet'
import './picker.css'

export interface ComboboxOption extends FilterableOption {
  description?: string
}

export interface ComboboxProps {
  label: string
  options: readonly ComboboxOption[]
  value: string | null
  onChange: (next: string) => void
  placeholder?: string
  hint?: string
  error?: string
  disabled?: boolean
  /** When set, typing a name that is not in the list offers to add it. */
  onCreate?: (text: string) => void
}

const CREATE = '\u0000create'

/**
 * Choose from a long list by typing. Matches the label and any keywords, such as the grid
 * name behind a preferred name. Can offer to add what was typed.
 */
export function Combobox({
  label,
  options,
  value,
  onChange,
  placeholder = 'Search',
  hint,
  error,
  disabled,
  onCreate,
}: ComboboxProps) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const search = useRef<HTMLInputElement | null>(null)
  const selected = options.find((o) => o.value === value)

  const typed = query.trim()
  const visible = useMemo(() => {
    const matches = filterOptions(options, query).map((o) => ({
      value: o.value,
      label: o.label,
      description: o.description,
    }))
    const exists = options.some((o) => o.label.toLowerCase() === typed.toLowerCase())
    if (onCreate && typed && !exists) {
      matches.push({ value: CREATE, label: `Add "${typed}"`, description: undefined })
    }
    return matches
  }, [options, query, typed, onCreate])

  const close = () => setOpen(false)

  const choose = (next: string) => {
    if (next === CREATE) onCreate?.(typed)
    else onChange(next)
    close()
  }

  return (
    <>
      <PickerTrigger
        label={label}
        valueText={selected?.label ?? ''}
        placeholder={placeholder}
        hint={hint}
        error={error}
        disabled={disabled}
        onOpen={() => {
          setQuery('')
          setOpen(true)
        }}
      />
      <Sheet open={open} title={label} onClose={close}>
        <div className="fx-combobox">
          <SearchBox
            value={query}
            onClear={() => {
              setQuery('')
              search.current?.focus()
            }}
          >
            <input
              ref={search}
              type="search"
              data-autofocus=""
              aria-label={`Search ${label}`}
              className="fx-field__control"
              placeholder={placeholder}
              value={query}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault()
                  document.querySelector<HTMLElement>('.fx-combobox [role="option"]')?.focus()
                }
              }}
            />
          </SearchBox>
          {visible.length > 0 ? (
            <OptionList
              label={label}
              options={visible}
              value={value}
              roving={false}
              onSelect={choose}
              onLeaveTop={() => search.current?.focus()}
            />
          ) : (
            <p className="fx-combobox__empty">No matches</p>
          )}
        </div>
      </Sheet>
    </>
  )
}
