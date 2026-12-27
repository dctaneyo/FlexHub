import { useEffect, useMemo, useState } from 'react'
import { sameName } from '../batches/quickAdd'
import { minutesIntoDay } from '../batches/timer'
import { Button } from '../design/Button'
import { ConfirmDialog } from '../design/ConfirmDialog'
import { cx } from '../design/cx'
import { formatLong, todayIso } from '../design/date'
import { Menu } from '../design/Menu'
import { Sheet } from '../design/Sheet'
import { Switch } from '../design/Switch'
import { Text } from '../design/Text'
import { TextField } from '../design/TextField'
import { useToast } from '../design/Toast'
import { formatRange } from '../design/time'
import { PrintSheet } from '../grid/PrintSheet'
import { PersonProfile } from '../person/PersonScreen'
import { awayNow } from '../schedule/due'
import { entriesFor, spikesFor } from '../schedule/model'
import { saveCenters, savePrintHidden } from '../settings/actions'
import { useSettings } from '../settings/useSettings'
import { EmptyState } from '../shell/EmptyState'
import { Loading } from '../shell/Loading'
import { useRouter } from '../shell/router'
import { useLayout } from '../shell/useLayout'
import { useRows } from '../sync/useRows'
import { useClock } from '../useClock'
import {
  applyImport,
  applyPaste,
  mergePeople,
  removeMember,
  restoreMember,
  saveMember,
  savePerson,
  saveToday,
  setSfs,
} from './actions'
import { CenterChips } from './CenterChips'
import { centerName, centersOnDay, inCenter, isOwned, OWNED_CENTER, toStored } from './centers'
import { clearDay, type DayClear, describeClear, inspectDay, restoreDay } from './clearDay'
import { importAvailable } from './import/api'
import { ImportHistory } from './import/ImportHistory'
import { ImportSheet } from './import/ImportSheet'
import { missingCenters } from './import/planPaste'
import { MemberSheet } from './MemberSheet'
import { MemberTags } from './MemberTags'
import { PersonSheet } from './PersonSheet'
import { quickActions, todayToggle } from './quick'
import type { Member } from './roster'
import { SfsSheet } from './SfsSheet'
import { TeamPanel } from './TeamPanel'
import { arrange, type SortKey, type TableSort, TeamTable } from './TeamTable'
import { TodaySheet } from './TodaySheet'
import { useDayRoster } from './useDayRoster'
import { useQuickRun } from './useQuickRun'
import { useShiftEdits } from './useShiftEdits'
import './team.css'

/** "292 working", the number heavy and the word light, and how many called out when any did. */
function CountLine({ members }: { members: readonly Member[] }) {
  const out = members.filter((m) => m.callOut).length
  return (
    <>
      <span className="fx-team__n">{members.length - out}</span>{' '}
      <span className="fx-team__word">working{out > 0 ? `, ${out} called out` : ''}</span>
    </>
  )
}
/** The people working on one day. Add, change or remove anyone at any time. */
export function TeamScreen() {
  const { navigate } = useRouter()
  const { date, setDate, dayId, members, known, ready, firstSync } = useDayRoster()
  const runQuick = useQuickRun(date, dayId, members)
  const minutesNowOrNull = () => (date === todayIso() ? minutesIntoDay(date, Date.now()) : null)
  const entryRows = useRows('scheduleEntries')
  const spikeRows = useRows('spikes')
  const { settings } = useSettings()
  const now = useClock(30_000)
  const [adding, setAdding] = useState(false)
  // Off a wide screen, the person picked is in a sheet, since there is no panel to hold them.
  const [sheetId, setSheetId] = useState<string | null>(null)
  const [personEdit, setPersonEdit] = useState<Member | null>(null)
  const [todayFor, setTodayFor] = useState<Member | null>(null)
  const [importing, setImporting] = useState(false)
  const [picking, setPicking] = useState(false)
  const [printing, setPrinting] = useState(false)
  const [history, setHistory] = useState(false)
  const [clearing, setClearing] = useState<DayClear | null>(null)
  const [alsoPeople, setAlsoPeople] = useState(true)
  const [canImport, setCanImport] = useState<boolean | null>(null)
  // A tablet or desktop shows the team as a table; a wide screen adds a panel for the one picked.
  const layout = useLayout()
  const table = layout !== 'phone'
  const wide = layout === 'wide'
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [checked, setChecked] = useState<ReadonlySet<string>>(new Set())
  const [query, setQuery] = useState('')
  // Only one work center, or everyone. Cleared when the center is no longer on the day.
  const [centerFilter, setCenterFilter] = useState<string | null | undefined>(undefined)
  // A tablet or desktop shows a profile in a sheet over the team; a phone goes to its own page.
  const [profileId, setProfileId] = useState<string | null>(null)
  const [sort, setSort] = useState<TableSort>({ key: 'shift', dir: 1 })
  const { toast } = useToast()

  useEffect(() => {
    void importAvailable().then(setCanImport)
  }, [])

  // Who is out on a break or meal right now, shown on their row so Team agrees with Floor.
  const awayById = useMemo(
    () =>
      new Map(
        date === todayIso()
          ? awayNow(members, entriesFor(dayId, entryRows.rows), now).map((a) => [
              a.member.id,
              a.entry.kind,
            ])
          : [],
      ),
    [date, dayId, members, entryRows.rows, now],
  )
  const dayEntries = useMemo(() => entriesFor(dayId, entryRows.rows), [dayId, entryRows.rows])
  const onDay = useMemo(() => new Set(members.map((m) => m.personId)), [members])
  const isToday = date === todayIso()
  const spikes = useMemo(() => spikesFor(dayId, spikeRows.rows), [dayId, spikeRows.rows])
  const edits = useShiftEdits({
    date,
    members,
    entries: dayEntries,
    spikes,
    minutesNow: isToday ? minutesIntoDay(date, Date.now()) : null,
  })

  /** Starts the day over: everything on it goes, and Undo brings it all back. */
  const confirmClear = async () => {
    if (!clearing) return
    const c = clearing
    const withPeople = alsoPeople && c.people.length > 0
    setClearing(null)
    await clearDay(c, { people: withPeople })
    toast({
      message: `Cleared ${formatLong(date)}`,
      duration: 8000,
      actionLabel: 'Undo',
      onAction: () => void restoreDay(c, { people: withPeople }),
    })
  }
  const remove = async (member: Member) => {
    setSheetId(null)
    await removeMember(member.id)
    toast({
      message: `Removed ${member.name}`,
      actionLabel: 'Undo',
      onAction: () => void restoreMember(member.id),
    })
  }

  const openProfile = (personId: string) => {
    setSheetId(null)
    if (table) setProfileId(personId)
    else navigate(`/team/${personId}`)
  }
  const removeMany = async (list: readonly Member[]) => {
    setChecked(new Set())
    for (const m of list) await removeMember(m.id)
    toast({
      message: `Removed ${list.length} from the day`,
      actionLabel: 'Undo',
      onAction: () => {
        for (const m of list) void restoreMember(m.id)
      },
    })
  }
  const centers = useMemo(() => centersOnDay(members), [members])
  // With more than one work center on the day, Team opens on Fulfillment; All is one tap away.
  const activeCenter =
    centerFilter === undefined
      ? centers.length > 1 && centers.some((c) => c.name === OWNED_CENTER)
        ? OWNED_CENTER
        : null
      : centers.some((c) => c.name === centerFilter)
        ? centerFilter
        : null
  const shown = useMemo(
    () => arrange(members, query, sort, activeCenter),
    [members, query, sort, activeCenter],
  )
  const picked = members.find((m) => m.id === selectedId) ?? null
  const ticked = members.filter((m) => checked.has(m.id))
  const split = wide && members.length > 0
  const quickItems = (m: Member) =>
    quickActions(m, minutesNowOrNull()).map((a) => ({
      label: a.label,
      destructive: a.destructive,
      // The time is read when you tap, not when the screen was last drawn.
      onSelect: () =>
        void runQuick(m, quickActions(m, minutesNowOrNull()).find((x) => x.id === a.id) ?? a),
    }))
  const sortBy = (key: SortKey) =>
    setSort((cur) => (cur.key === key ? { key, dir: cur.dir === 1 ? -1 : 1 } : { key, dir: 1 }))
  /** The person picked, with their day and everything that can be done: in the panel or a sheet. */
  const panelFor = (m: Member | null, bare = false) => (
    <TeamPanel
      member={m}
      checked={ticked}
      all={members}
      entries={dayEntries}
      away={awayById}
      nowMin={minutesNowOrNull()}
      rules={settings.rules}
      bare={bare}
      onChangeShift={(x) => {
        setSheetId(null)
        edits.changeShift(x)
      }}
      onChangeEntry={(x, kind, entry) => {
        setSheetId(null)
        edits.changeEntry(x, kind, entry)
      }}
      onToday={(x) => {
        setSheetId(null)
        setTodayFor(x)
      }}
      onPerson={(x) => {
        setSheetId(null)
        setPersonEdit(x)
      }}
      onToggle={(x, flag, on) => void runQuick(x, todayToggle(x, flag, on))}
      onProfile={(x) => openProfile(x.personId)}
      onQuick={(x, a) => {
        // The time is read when you tap, not when the screen was last drawn.
        const fresh = quickActions(x, minutesNowOrNull()).find((q) => q.id === a.id) ?? a
        void runQuick(x, fresh)
      }}
      onRemove={(x) => void remove(x)}
      onSfs={(everyone, on) => {
        // The SFS team is Fulfillment's: ticked people from other work centers are left as they are.
        const list = everyone.filter((x) => isOwned(x.workCenter))
        if (list.length === 0) {
          toast({ message: 'The SFS team is for people working in Fulfillment.' })
          return
        }
        void setSfs(
          list.map((x) => x.id),
          on,
        )
        toast({ message: `${list.length} ${on ? 'put on' : 'taken off'} SFS` })
      }}
      onRemoveMany={(list) => void removeMany(list)}
      onClearTicks={() => setChecked(new Set())}
    />
  )
  return (
    <div className={cx('fx-team', split && 'fx-team--split')}>
      <div className="fx-team__main">
        {!ready ? (
          firstSync.loading ? (
            <Loading received={firstSync.received} />
          ) : null
        ) : members.length === 0 ? (
          <>
            {/* The same buttons in the same place as when there is a team: nothing above them. */}
            <div className="fx-team__head">
              <div className="fx-team__actions">
                <Button
                  variant="primary"
                  icon="import"
                  aria-label="Import the grid"
                  onClick={() => setImporting(true)}
                >
                  Import
                </Button>
                <Button variant="secondary" icon="plus" onClick={() => setAdding(true)}>
                  Add TM
                </Button>
              </div>
            </div>
            <EmptyState
              icon="team"
              title="No team added yet"
              message={`Paste the daily grid, or add the people working ${isToday ? 'today' : formatLong(date)} one at a time.`}
            />
          </>
        ) : (
          <>
            <div className="fx-team__head">
              <div className="fx-team__actions">
                {/* The daily start is reading the grid, so that is the main button. */}
                <Button
                  variant="primary"
                  icon="import"
                  aria-label="Import the grid"
                  onClick={() => setImporting(true)}
                >
                  Import
                </Button>
                <Button variant="secondary" icon="plus" onClick={() => setAdding(true)}>
                  Add TM
                </Button>
              </div>
              <h2 className="fx-team__count">
                <CountLine members={members} />
              </h2>
              {table ? (
                <div className="fx-team__search">
                  <TextField
                    label="Search team"
                    type="search"
                    value={query}
                    onChange={setQuery}
                    placeholder="Search"
                  />
                </div>
              ) : null}
              <Menu
                label="More for the team"
                items={[
                  { label: 'SFS team', onSelect: () => setPicking(true) },
                  { label: 'Print the grid', onSelect: () => setPrinting(true) },
                  { label: 'Import history', onSelect: () => setHistory(true) },
                ]}
              />
            </div>
            <CenterChips
              centers={centers}
              total={members.length}
              value={activeCenter}
              onChange={setCenterFilter}
            />
            {table ? (
              shown.length === 0 ? (
                <Text tone="graphite">No one matches “{query.trim()}”.</Text>
              ) : (
                <TeamTable
                  members={shown}
                  showCenter={centers.length > 1}
                  all={members}
                  entries={dayEntries}
                  away={awayById}
                  nowMin={minutesNowOrNull()}
                  wide={wide}
                  selectedId={selectedId}
                  checked={checked}
                  sort={sort}
                  onSort={sortBy}
                  onPick={(m) =>
                    wide ? setSelectedId((cur) => (cur === m.id ? null : m.id)) : setSheetId(m.id)
                  }
                  onCheck={(id, on) =>
                    setChecked((cur) => {
                      const next = new Set(cur)
                      if (on) next.add(id)
                      else next.delete(id)
                      return next
                    })
                  }
                  onCheckAll={(on) => setChecked(on ? new Set(shown.map((m) => m.id)) : new Set())}
                  quickItems={quickItems}
                />
              )
            ) : (
              <ul className="fx-roster fx-roster--columns">
                {members
                  .filter((m) => activeCenter === null || inCenter(m, activeCenter))
                  .map((m) => (
                    <li key={m.id} className="fx-roster__item">
                      <button
                        type="button"
                        className="fx-roster__row"
                        data-called-out={m.callOut || undefined}
                        onClick={() => setSheetId(m.id)}
                      >
                        <span className="fx-roster__who">
                          <span className="fx-roster__line">
                            <strong className="fx-roster__name">{m.name}</strong>{' '}
                            <span className="fx-roster__badges">
                              <MemberTags member={m} nowMin={null} part="badges" />
                            </span>
                          </span>{' '}
                          <span className="fx-roster__shift">
                            {formatRange(m.startMin, m.endMin)}
                            {isOwned(m.workCenter) ? '' : ` · ${centerName(m.workCenter)}`}
                            {m.partnerId
                              ? ` · with ${members.find((o) => o.id === m.partnerId)?.name ?? ''}`
                              : ''}
                          </span>
                        </span>{' '}
                        <span className="fx-roster__tags">
                          <MemberTags
                            member={m}
                            away={awayById.get(m.id)}
                            nowMin={minutesNowOrNull()}
                            part="status"
                          />
                        </span>
                      </button>
                    </li>
                  ))}
              </ul>
            )}
          </>
        )}
        {members.length > 0 ? (
          <div className="fx-team__danger">
            <Button
              variant="quiet"
              onClick={() => {
                setAlsoPeople(true)
                void inspectDay(date).then(setClearing)
              }}
            >
              Clear this day…
            </Button>
          </div>
        ) : null}
      </div>
      {split ? (
        <aside className="fx-team__panel" aria-label="Team details">
          {panelFor(picked)}
        </aside>
      ) : null}
      {profileId ? (
        <Sheet
          open
          title={members.find((m) => m.personId === profileId)?.name ?? 'Profile'}
          onClose={() => setProfileId(null)}
        >
          <PersonProfile personId={profileId} embedded />
        </Sheet>
      ) : null}
      <ConfirmDialog
        open={clearing !== null}
        title={`Clear ${formatLong(date)}?`}
        message={
          clearing
            ? `This removes ${describeClear(clearing)}. It starts the day over; nothing on other days changes.`
            : ''
        }
        confirmLabel="Clear day"
        destructive
        onConfirm={() => void confirmClear()}
        onCancel={() => setClearing(null)}
      >
        {clearing && clearing.people.length > 0 ? (
          <Switch
            label={`Also remove ${clearing.people.length === 1 ? '1 person' : `${clearing.people.length} people`} who ${clearing.people.length === 1 ? 'is' : 'are'} on no other day`}
            checked={alsoPeople}
            onChange={setAlsoPeople}
          />
        ) : null}
      </ConfirmDialog>
      {importing ? (
        <ImportSheet
          date={date}
          onDateChange={setDate}
          people={known}
          members={members}
          onClose={() => setImporting(false)}
          photosAvailable={canImport === true}
          ready={ready}
          onApply={(items) => {
            setImporting(false)
            void applyImport(date, items).then(() =>
              toast({ message: `Added ${items.length} to ${formatLong(date)}` }),
            )
          }}
          onApplyPaste={(items) => {
            setImporting(false)
            void (async () => {
              // A center the list has not met yet is added to it, so it can be picked by hand too.
              const fresh = missingCenters(
                items.map((i) => i.row),
                settings.centers,
              )
              toast({ message: `Adding ${items.length} to ${formatLong(date)}`, duration: 2500 })
              if (fresh.length > 0) await saveCenters([...settings.centers, ...fresh])
              await applyPaste(date, items)
              toast({
                message: `Added ${items.length} to ${formatLong(date)}`,
              })
            })()
          }}
        />
      ) : null}

      {history ? <ImportHistory onClose={() => setHistory(false)} /> : null}
      {printing ? (
        <PrintSheet
          date={date}
          members={members}
          centers={settings.centers}
          hidden={settings.printHidden}
          onHiddenChange={(list) => void savePrintHidden(list)}
          onClose={() => setPrinting(false)}
        />
      ) : null}
      {picking ? (
        <SfsSheet
          members={members}
          onClose={() => setPicking(false)}
          onSave={(shiftId, on) => void setSfs([shiftId], on)}
        />
      ) : null}

      {adding ? (
        <MemberSheet
          people={known}
          onDay={onDay}
          onClose={() => setAdding(false)}
          onSave={(form, personId) => {
            setAdding(false)
            // Typing the name of someone known adds that person, not a second copy of them.
            // Someone already known with this name but no ID is that person: the ID is added to them.
            const same = personId
              ? undefined
              : sameName(
                  form.gridName,
                  known.filter((p) => !p.employeeId),
                  onDay,
                )
            void saveMember({
              date,
              form: same ? { ...form, homeCenter: toStored(same.homeCenter) } : form,
              personId: personId ?? same?.id,
              knownPeople: known,
              members,
            })
          }}
        />
      ) : null}
      <Sheet
        open={sheetId !== null && !wide && members.some((m) => m.id === sheetId)}
        title={members.find((m) => m.id === sheetId)?.name ?? ''}
        onClose={() => setSheetId(null)}
      >
        {panelFor(members.find((m) => m.id === sheetId) ?? null, true)}
      </Sheet>
      {personEdit ? (
        <PersonSheet
          key={personEdit.personId}
          title={`Edit ${personEdit.name}`}
          initial={{
            gridName: personEdit.gridName,
            preferredName: personEdit.preferredName,
            employeeId: personEdit.employeeId,
            homeCenter: personEdit.homeCenter ?? null,
            fulfillmentTrained: personEdit.trained === true,
          }}
          others={known.filter((p) => p.id !== personEdit.personId)}
          onMerge={(into) => {
            const was = personEdit
            setPersonEdit(null)
            void mergePeople(was.personId, into.id).then(({ twice }) =>
              toast({
                message:
                  twice > 0
                    ? `${was.name} is merged into ${into.gridName}, and is on ${twice === 1 ? 'a day' : `${twice} days`} twice. Remove the extra shift.`
                    : `${was.name} is merged into ${into.gridName}`,
                duration: 8000,
              }),
            )
          }}
          onClose={() => setPersonEdit(null)}
          onSave={(form) => {
            const was = personEdit
            setPersonEdit(null)
            void savePerson({ personId: was.personId, ...form })
            toast({
              message: `Saved ${was.name}`,
              actionLabel: 'Undo',
              onAction: () =>
                void savePerson({
                  personId: was.personId,
                  gridName: was.gridName,
                  preferredName: was.preferredName,
                  employeeId: was.employeeId,
                  homeCenter: was.homeCenter ?? null,
                  fulfillmentTrained: was.trained === true,
                }),
            })
          }}
        />
      ) : null}
      {todayFor ? (
        <TodaySheet
          key={todayFor.id}
          title={`${todayFor.name} today`}
          badges={todayFor.badges.join(', ')}
          partnerId={todayFor.partnerId}
          partnerOptions={members
            // Breaks and meals are taken together only inside Fulfillment.
            .filter((o) => o.id !== todayFor.id && !o.isTl && !o.callOut && isOwned(o.workCenter))
            .map((o) => ({ id: o.id, label: o.name }))}
          onClose={() => setTodayFor(null)}
          onSave={(badges, partnerId) => {
            const who = todayFor
            setTodayFor(null)
            void saveToday({ shiftId: who.id, badges, partnerId, members })
          }}
        />
      ) : null}
      {edits.sheets}
    </div>
  )
}
