import type { CSSProperties, ReactNode } from 'react'
import { Link } from '../shell/router'
import { ControlsDemo } from './ControlsDemo'
import { Icon } from './Icon'
import { iconNames } from './icons'
import { OverlaysDemo } from './OverlaysDemo'
import { Rule } from './Rule'
import { Stack } from './Stack'
import { Text } from './Text'
import { ThemeSwitch } from './ThemeSwitch'
import { useTheme } from './useTheme'
import './style-guide.css'

const colors: Array<{ token: string; role: string }> = [
  { token: 'paper', role: 'Page background' },
  { token: 'sheet', role: 'Sheets and overlays' },
  { token: 'press', role: 'A row or control being pressed' },
  { token: 'ink', role: 'Primary text' },
  { token: 'graphite', role: 'Secondary text' },
  { token: 'rule', role: 'Hairline dividers' },
  { token: 'edge', role: 'Control borders' },
  { token: 'spruce', role: 'Primary action and focus' },
  { token: 'on-spruce', role: 'Text on spruce' },
  { token: 'watch', role: 'Timer mark from 25 minutes' },
  { token: 'over', role: 'Timer mark past 30 minutes' },
  { token: 'watch-tint', role: 'Timer cell fill from 25 minutes' },
  { token: 'over-tint', role: 'Timer cell fill past 30 minutes' },
]

const typeScale: Array<{
  variant: Parameters<typeof Text>[0]['variant']
  name: string
  px: number
  sample: string
}> = [
  { variant: 'title1', name: 'Title 1', px: 34, sample: 'Friday, Nov 30' },
  { variant: 'title2', name: 'Title 2', px: 28, sample: 'Next 30 minutes' },
  { variant: 'title3', name: 'Title 3', px: 23, sample: 'Carried over' },
  { variant: 'lead', name: 'Lead', px: 19, sample: 'Kamalani goes to break at 10:15a.' },
  {
    variant: 'body',
    name: 'Body',
    px: 16,
    sample: 'Spike at 10:00a needs 15 more team members, so breaks move to 11:00a.',
  },
  { variant: 'label', name: 'Label', px: 14, sample: 'Preferred name' },
  { variant: 'caption', name: 'Caption', px: 12, sample: 'Synced 2 minutes ago' },
]

const spacing = ['1', '2', '3', '4', '6', '8', '12', '16'] as const

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <section className="fx-guide__section">
      <Stack gap="2">
        <Text as="h2" variant="title2">
          {title}
        </Text>
        {note ? (
          <Text tone="graphite" className="fx-guide__note">
            {note}
          </Text>
        ) : null}
      </Stack>
      {children}
    </section>
  )
}

export function StyleGuide() {
  const { preference, resolved, setPreference } = useTheme()

  return (
    <main className="fx-guide">
      <header className="fx-guide__header">
        <Stack gap="2" className="fx-guide__intro">
          <Link href="/schedule" className="fx-guide__back">
            <Text as="span" variant="label" tone="accent">
              Back to FlexHub
            </Text>
          </Link>
          <Text as="h1" variant="title1">
            Quarter
          </Text>
          <Text variant="lead" tone="graphite">
            The FlexHub design system. Work here runs in quarter-hours, so the system does too.
          </Text>
        </Stack>
        <Stack gap="2" align="start" className="fx-guide__appearance">
          <ThemeSwitch value={preference} onChange={setPreference} />
          <Text variant="caption" tone="graphite" data-testid="resolved-theme">
            {preference === 'auto' ? `Following your device: ${resolved}` : `Fixed to ${resolved}`}
          </Text>
        </Stack>
      </header>

      <Rule />

      <Section
        title="Color"
        note="Every color is a token. Each pair that carries text is checked against WCAG contrast in both themes."
      >
        <ul className="fx-guide__rows">
          {colors.map(({ token, role }) => (
            <li key={token} className="fx-guide__row">
              <span
                className="fx-guide__swatch"
                style={{ '--swatch': `var(--${token})` } as CSSProperties}
              />
              <Text as="span" variant="label" data>
                --{token}
              </Text>
              <Text as="span" variant="label" tone="graphite">
                {role}
              </Text>
            </li>
          ))}
        </ul>

        <Stack gap="3">
          <Text as="h3" variant="title3">
            Timer states
          </Text>
          <div className="fx-guide__timers">
            <div className="fx-guide__timer">
              <Text as="span" variant="title2" data>
                12:04
              </Text>
              <Text as="span" variant="label" tone="graphite">
                On pace
              </Text>
            </div>
            <div className="fx-guide__timer" data-state="watch">
              <Text as="span" variant="title2" data>
                26:31
              </Text>
              <Text as="span" variant="label">
                25+ minutes
              </Text>
            </div>
            <div className="fx-guide__timer" data-state="over">
              <Text as="span" variant="title2" data>
                31:07
              </Text>
              <Text as="span" variant="label">
                Over 30
              </Text>
            </div>
          </div>
          <Text variant="caption" tone="graphite">
            State is never shown by color alone. The label says it too.
          </Text>
        </Stack>
      </Section>

      <Rule />

      <Section
        title="Type"
        note="Atkinson Hyperlegible, made to stay readable in glare. Times, timers and IDs use its monospaced sibling so digits never shift."
      >
        <ul className="fx-guide__rows">
          {typeScale.map(({ variant, name, px, sample }) => (
            <li key={name} className="fx-guide__type-row">
              <Text as="span" variant="caption" tone="graphite" data>
                {name} {px}px
              </Text>
              <Text variant={variant}>{sample}</Text>
            </li>
          ))}
          <li className="fx-guide__type-row">
            <Text as="span" variant="caption" tone="graphite" data>
              Numeral 48px
            </Text>
            <Text as="span" variant="numeral" data>
              10:15
            </Text>
          </li>
          <li className="fx-guide__type-row">
            <Text as="span" variant="caption" tone="graphite" data>
              Data
            </Text>
            <Text as="span" data>
              (1258) 5a-3p 9:30p
            </Text>
          </li>
        </ul>
      </Section>

      <Rule />

      <Section
        title="Spacing and shape"
        note="Spacing moves in 4px steps. Corners are square or lightly rounded. Nothing has a shadow."
      >
        <ul className="fx-guide__rows">
          {spacing.map((step) => (
            <li key={step} className="fx-guide__row" data-kind="space">
              <span
                className="fx-guide__space"
                style={{ '--size': `var(--space-${step})` } as CSSProperties}
              />
              <Text as="span" variant="label" data>
                space-{step}
              </Text>
              <Text as="span" variant="label" tone="graphite" data>
                {Number(step) * 4}px
              </Text>
            </li>
          ))}
        </ul>
        <div className="fx-guide__shapes">
          <div className="fx-guide__shape" data-shape="control">
            <Text as="span" variant="caption" tone="graphite">
              Control 6px
            </Text>
          </div>
          <div className="fx-guide__shape" data-shape="sheet">
            <Text as="span" variant="caption" tone="graphite">
              Sheet 14px
            </Text>
          </div>
          <div className="fx-guide__shape" data-shape="square">
            <Text as="span" variant="caption" tone="graphite">
              Cells 0
            </Text>
          </div>
        </div>
      </Section>

      <Rule />

      <Section
        title="Controls"
        note="Every control is built for FlexHub. Try them: none uses a browser widget."
      >
        <ControlsDemo />
      </Section>

      <Rule />

      <Section
        title="Overlays and pickers"
        note="Sheets, dialogs, menus, pickers and toasts. Nothing here is a browser popup."
      >
        <OverlaysDemo />
      </Section>

      <Rule />

      <Section
        title="Touch targets"
        note="Anything you tap is at least 48px. Primary actions and timer cells are 56px or more."
      >
        <div className="fx-guide__targets">
          <div className="fx-guide__target" data-size="min">
            <Text as="span" variant="label">
              48
            </Text>
          </div>
          <div className="fx-guide__target" data-size="primary">
            <Text as="span" variant="label">
              56
            </Text>
          </div>
        </div>
      </Section>

      <Rule />

      <Section
        title="Icons"
        note="Drawn for FlexHub on a 24px grid with square ends, like marks on a ruler."
      >
        <ul className="fx-guide__icons">
          {iconNames.map((name) => (
            <li key={name} className="fx-guide__icon">
              <Icon name={name} size="lg" />
              <Text as="span" variant="caption" tone="graphite" data>
                {name}
              </Text>
            </li>
          ))}
        </ul>
      </Section>
    </main>
  )
}
