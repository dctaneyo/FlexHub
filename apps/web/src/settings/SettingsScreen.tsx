import { useState } from 'react'
import { Button } from '../design/Button'
import { ConfirmDialog } from '../design/ConfirmDialog'
import { NumberStepper } from '../design/NumberStepper'
import { Picker } from '../design/Picker'
import { Stack } from '../design/Stack'
import { Switch } from '../design/Switch'
import { Text } from '../design/Text'
import { TextField } from '../design/TextField'
import { useToast } from '../design/Toast'
import { formatTime } from '../design/time'
import { addCenter, OWNED_CENTER, removeCenter } from '../team/centers'
import { addTask } from '../team/support'
import {
  resetSettings,
  saveCenters,
  saveNoteWords,
  saveSetting,
  saveShortNames,
  saveTasks,
} from './actions'
import {
  boundsFor,
  FIELDS,
  type Field,
  type FieldId,
  KEEP_AWAKE,
  lengthText,
  MEAL_WARNING,
  resolveSettings,
} from './model'
import { NameList } from './NameList'
import { NoteKeywords } from './NoteKeywords'
import { useSettings } from './useSettings'
import './settings.css'

const SECTIONS: ReadonlyArray<{ title: string; note?: string; ids: readonly FieldId[] }> = [
  {
    title: 'Who schedules themselves',
    note: 'Starts outside these times schedule themselves.',
    ids: ['selfSchedule.before', 'selfSchedule.from'],
  },
  {
    title: 'Breaks',
    ids: ['break.minShift', 'break.earliest', 'break.ideal', 'break.latest'],
  },
  { title: 'Meals', ids: ['meal.minShift', 'meal.earliest', 'meal.latest'] },
  { title: 'Break to meal', ids: ['gap.ideal', 'gap.minimum'] },
  { title: 'Time left', ids: ['backWith'] },
  { title: 'Batch timers', ids: ['timer.watch', 'timer.over'] },
]

const show = (f: Field, value: number) =>
  f.kind === 'time' ? formatTime(value) : lengthText(value)

/** The numbers the planner and the timers follow. Every change is saved the moment it is made. */
export function SettingsScreen() {
  const { settings, saved } = useSettings()
  const { toast } = useToast()
  const [asking, setAsking] = useState(false)
  /** A short name for the sash, or none to go back to the name itself, with Undo. */
  const setShort = (name: string, short: string) => {
    const before = settings.shortNames
    const next = { ...before }
    if (short) next[name] = short
    else delete next[name]
    void saveShortNames(next)
    toast({
      message: short ? `${name} shows as ${short}` : `${name} shows its own name`,
      actionLabel: 'Undo',
      onAction: () => void saveShortNames(before),
    })
  }

  // The value of each field now, for working out what the others may be.
  const current = Object.fromEntries(
    FIELDS.map((f) => {
      const v = saved[f.id]
      return [f.id, typeof v === 'number' ? v : f.default]
    }),
  ) as Record<FieldId, number>
  const inForce = resolveSettings(saved)
  // What is on screen is what the planner follows, so show the resolved value.
  const currentValue = (f: Field): number => {
    const { rules, timer } = inForce
    const map: Record<FieldId, number> = {
      'selfSchedule.before': rules.selfSchedule.before,
      'selfSchedule.from': rules.selfSchedule.from,
      'break.minShift': rules.break.minShift,
      'break.earliest': rules.break.earliest,
      'break.ideal': rules.break.ideal,
      'break.latest': rules.break.latest,
      'meal.minShift': rules.meal.minShift,
      'meal.earliest': rules.meal.earliest,
      'meal.latest': rules.meal.latest,
      'gap.ideal': rules.gap.ideal,
      'gap.minimum': rules.gap.minimum,
      backWith: rules.backWith,
      'timer.watch': timer.watchMin,
      'timer.over': timer.overMin,
    }
    return map[f.id]
  }
  for (const f of FIELDS) current[f.id] = currentValue(f)

  const control = (f: Field) => {
    const value = currentValue(f)
    const hint = `${f.hint ? `${f.hint} ` : ''}Usually ${show(f, f.default)}${f.kind === 'minutes' ? ' minutes' : ''}.`
    if (f.kind === 'minutes') {
      const { min, max } = boundsFor(f.id, current)
      return (
        <Stack key={f.id} gap="1">
          <NumberStepper
            label={`${f.label} (minutes)`}
            value={value}
            min={min}
            max={max}
            onChange={(v) => void saveSetting(f.id, v)}
          />
          <Text variant="caption" tone="graphite">
            {hint}
          </Text>
        </Stack>
      )
    }
    const { min, max } = boundsFor(f.id, current)
    const options: Array<{ value: string; label: string }> = []
    for (let v = min; v <= max; v += f.step) options.push({ value: String(v), label: show(f, v) })
    return (
      <Picker
        key={f.id}
        label={f.label}
        hint={hint}
        options={options}
        value={String(value)}
        onChange={(v) => void saveSetting(f.id, Number(v))}
      />
    )
  }

  const rules = (section: (typeof SECTIONS)[number]) => (
    <section key={section.title} className="fx-settings__section" aria-label={section.title}>
      <Text as="h2" variant="title3">
        {section.title}
      </Text>
      {section.note ? (
        <Text tone="graphite" variant="label">
          {section.note}
        </Text>
      ) : null}
      {section.ids.map((id) => control(FIELDS.find((f) => f.id === id) as Field))}
    </section>
  )
  return (
    <div className="fx-settings">
      <Text tone="graphite">Applies at the next rebuild, on every device.</Text>
      {/* Side by side on a wider screen: the rules in one stack (two on a wide window), then this
          screen and the work centers. One stack on a phone. */}
      <div className="fx-settings__columns">
        <div className="fx-settings__rules">
          <div className="fx-settings__column">{SECTIONS.slice(0, 2).map(rules)}</div>
          <div className="fx-settings__column">{SECTIONS.slice(2).map(rules)}</div>
        </div>
        <div className="fx-settings__column">
          <section className="fx-settings__section" aria-label="Meal warning">
            <Text as="h2" variant="title3">
              Meal warning
            </Text>
            <Switch
              label="Warn when someone nears 6 hours with no meal logged"
              checked={settings.mealWarning}
              onChange={(on) => void saveSetting(MEAL_WARNING, on)}
            />
          </section>
          <section className="fx-settings__section" aria-label="Screen">
            <Text as="h2" variant="title3">
              Screen
            </Text>
            <Switch
              label="Keep the screen on while a batch is being timed"
              checked={settings.keepAwake}
              onChange={(on) => void saveSetting(KEEP_AWAKE, on)}
            />
          </section>
          <NameList
            title="Work centers"
            note={`Only ${OWNED_CENTER} is scheduled. Use Specialty > Tech for a sub-center. Tap a name to give it a short name for the Floor.`}
            names={settings.centers}
            fixed={[OWNED_CENTER]}
            shortNames={settings.shortNames}
            onShortName={setShort}
            onRemove={(name) => {
              const before = settings.centers
              void saveCenters(removeCenter(before, name))
              toast({
                message: `Removed ${name}. People already in it keep it.`,
                actionLabel: 'Undo',
                onAction: () => void saveCenters(before),
              })
            }}
            addLabel="New work center"
            addButton="Add work center"
            onAdd={(typed) => {
              const result = addCenter(settings.centers, typed)
              if ('error' in result) return result.error
              void saveCenters(result.list)
              return null
            }}
          />
          <NameList
            title="Tasks"
            note="What someone can be taken off batches for, besides a work center. Tap a name to give it a short name for the Floor."
            names={settings.tasks}
            shortNames={settings.shortNames}
            onShortName={setShort}
            onRemove={(name) => {
              const before = settings.tasks
              void saveTasks(before.filter((t) => t !== name))
              toast({
                message: `Removed ${name}`,
                actionLabel: 'Undo',
                onAction: () => void saveTasks(before),
              })
            }}
            addLabel="New task"
            addButton="Add task"
            onAdd={(typed) => {
              const result = addTask(settings.tasks, typed)
              if ('error' in result) return result.error
              void saveTasks(result.list)
              return null
            }}
          />
          <NoteKeywords words={settings.noteWords} onSave={(next) => void saveNoteWords(next)} />
        </div>
      </div>
      <div className="fx-settings__reset">
        <Button variant="destructive" onClick={() => setAsking(true)}>
          Put everything back to usual
        </Button>
      </div>
      <ConfirmDialog
        open={asking}
        title="Put every setting back?"
        message="Back to the usual numbers. Rebuild to apply."
        confirmLabel="Put back"
        destructive
        onConfirm={() => {
          setAsking(false)
          void resetSettings().then(() => toast({ message: 'Settings are back to usual' }))
        }}
        onCancel={() => setAsking(false)}
      />
    </div>
  )
}
