import type { ReactNode } from 'react'

/**
 * The FlexHub icon set. Drawn on a 24px grid with square caps and mitered joins so the
 * strokes read like ruler marks. Stroke width comes from --icon-stroke (see icon.css).
 * Add icons here only when a screen needs them.
 */
export const icons = {
  // Navigation
  schedule: (
    <>
      <path d="M7 3v18" />
      <path d="M7 4h10M7 12h10M7 20h10" />
      <path d="M7 8h6M7 16h6" />
    </>
  ),
  batches: (
    <>
      <circle cx="12" cy="13.5" r="7.5" />
      <path d="M9.5 3h5M12 3v3M12 13.5V9" />
    </>
  ),
  notes: (
    <>
      <path d="M5 3.5h14v17H5z" />
      <path d="M8.5 8.5h7M8.5 12.5h7M8.5 16.5h4" />
    </>
  ),
  team: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20.5v-1a5.5 5.5 0 0 1 5.5-5.5h2a5.5 5.5 0 0 1 5.5 5.5v1" />
      <path d="M15.5 4.8a3.5 3.5 0 0 1 0 6.4M18 13.6a5.5 5.5 0 0 1 3.5 5.9v1" />
    </>
  ),
  // Ways of looking at the schedule
  timeline: (
    <>
      <path d="M3 4v16" />
      <path d="M7 7h8M10 12h10M7 17h6" />
    </>
  ),
  person: (
    <>
      <circle cx="12" cy="8" r="3.5" />
      <path d="M5 20.5v-1a5.5 5.5 0 0 1 5.5-5.5h3a5.5 5.5 0 0 1 5.5 5.5v1" />
    </>
  ),
  plan: (
    <>
      <path d="M4 4h16v16H4z" />
      <path d="M4 10h16M10 10v10" />
    </>
  ),
  // The sidebar: a window with its left column marked off.
  sidebar: (
    <>
      <path d="M3 5h18v14H3z" />
      <path d="M9 5v14" />
    </>
  ),
  // A cog, for settings of every kind. From Lucide (lucide.dev, ISC license), which draws it with
  // round corners, so this one keeps them.
  settings: (
    <g strokeLinecap="round" strokeLinejoin="round">
      <path d="M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915" />
      <circle cx="12" cy="12" r="3" />
    </g>
  ),
  /** A doorway with an arrow leaving it. */
  'sign-out': (
    <>
      <path d="M14 4H5v16h9" />
      <path d="M10 12h11M17 8l4 4-4 4" />
    </>
  ),

  // Actions
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  plus: <path d="M12 5v14M5 12h14" />,
  /** An arrow dropping into a tray: bring something in. */
  import: <path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 19.5h14" />,
  minus: <path d="M5 12h14" />,
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="M15.5 15.5L21 21" />
    </>
  ),
  backspace: (
    <>
      <path d="M9 5h12v14H9l-6-7z" />
      <path d="M12.5 9.5l5 5M17.5 9.5l-5 5" />
    </>
  ),
  undo: (
    <>
      <path d="M9 5L4 10l5 5" />
      <path d="M4 10h9.5a5.5 5.5 0 0 1 0 11H9" />
    </>
  ),

  more: <path d="M12 6h.01M12 12h.01M12 18h.01" strokeWidth="3" />,

  /** A pushpin: a note that stays in view. */
  pin: <path d="M8 3h8M9.5 3v6L7 12.5V15h10v-2.5L14.5 9V3M12 15v6" />,
  // Working on a line of notes
  checkbox: (
    <>
      <path d="M4 4h16v16H4z" />
      <path d="M8 12.5l3 3 5-6" />
    </>
  ),
  indent: <path d="M20 4v16M4 12h12M12 8l4 4-4 4" />,
  outdent: <path d="M4 4v16M20 12H8M12 8l-4 4 4 4" />,
  mention: (
    <>
      <circle cx="12" cy="12" r="3.5" />
      <path d="M15.5 8.5v5a2.75 2.75 0 0 0 5.5 0V12a9 9 0 1 0-4 7.5" />
    </>
  ),
  // Direction
  'arrow-up': <path d="M12 19V5m-6 6l6-6 6 6" />,
  'chevron-up': <path d="M6 15l6-6 6 6" />,
  'chevron-down': <path d="M6 9l6 6 6-6" />,
  'chevron-left': <path d="M15 6l-6 6 6 6" />,
  'chevron-right': <path d="M9 6l6 6-6 6" />,

  // Theme
  sun: (
    <>
      <circle cx="12" cy="12" r="3.8" />
      <path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" />
    </>
  ),
  moon: <path d="M20 14.2A8.5 8.5 0 0 1 9.8 4a8.5 8.5 0 1 0 10.2 10.2z" />,
  contrast: (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor" />
    </>
  ),

  // Status
  offline: (
    <>
      <path d="M5 19v-3M10 19v-6M15 19V9M20 19V5" />
      <path d="M3 3l18 18" />
    </>
  ),
} satisfies Record<string, ReactNode>

export type IconName = keyof typeof icons

export const iconNames = Object.keys(icons) as IconName[]
