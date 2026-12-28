import { Glass, type GlassOptics } from '@samasante/liquid-glass'
import { type CSSProperties, useLayoutEffect, useRef, useState } from 'react'
import { GlassSwitch } from './GlassSwitch'
import './glass.css'

/**
 * A test bench for real liquid glass (a lens that bends what is under it), not linked from
 * anywhere: a switch, a menu and a toast over a corner of the Floor, to judge on an iPhone before
 * any of it goes into the app. Built on @samasante/liquid-glass (MIT).
 */

/** The page's color field, the same as the app's background. */
const FIELD = 'var(--field)'

// Bright and light, like the app: a soft rim bend, a little colour split and a sheen.
const PANEL: Partial<GlassOptics> = {
  mapSize: 256,
  clipToShape: true,
  softEdge: true,
  depth: 0.9,
  curvature: 0.45,
  dispersion: 0.5,
  strength: 0.35,
  bend: 0.7,
  bendWidth: 0.1,
  frost: 2,
  brightness: 0.2,
  specular: 1.2,
  sheenAngle: 45,
  glow: 0.3,
  glowSpread: 1,
  glowFalloff: 1,
  sheen: 1,
  sheenWidth: 2,
}

const TILES = [
  { n: 'Tia', big: '31:05', small: 'Over 30', tone: 'over' },
  { n: 'Sam', big: '26:12', small: 'Check', tone: 'watch' },
  { n: 'Ren', big: '18:40', small: 'Timing', tone: 'run' },
  { n: 'Lee', big: 'Meal by 12:00p', small: 'Meal compliance', tone: '' },
  { n: 'Kim', big: 'Break 9:45a', small: 'in 5 min', tone: '' },
  { n: 'Jo', big: '33:40', small: 'Over 30', tone: 'over' },
]
const FILL: Record<string, CSSProperties> = {
  over: { background: 'var(--fill-over)', color: 'var(--on-tile-over)' },
  watch: { background: 'var(--fill-watch)', color: 'var(--on-tile-watch)' },
  run: { background: 'var(--fill-run)', color: 'var(--on-tile-run)' },
  '': { background: 'var(--tile)', color: 'var(--ink)' },
}

/** What a floating panel bends: the page behind it, drawn again under the panel's own box. */
function Behind({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <div
      aria-hidden="true"
      style={{ position: 'absolute', left: -x, top: -y, width: w, height: h, background: FIELD }}
    >
      <Tiles />
    </div>
  )
}
function Tiles() {
  return (
    <div className="fx-glasslab__tiles">
      {TILES.map((t) => (
        <div key={t.n} className="fx-glasslab__tile" style={FILL[t.tone]}>
          <b>{t.n}</b>
          <span data-big={t.big.length < 6 ? 'true' : undefined}>{t.big}</span>
          <i>{t.small}</i>
        </div>
      ))}
    </div>
  )
}

export function GlassLab() {
  const page = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState({ w: 390, h: 844 })
  useLayoutEffect(() => {
    const el = page.current
    if (!el) return
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const [on, setOn] = useState({ called: false, sfs: true, training: false })
  const [menu, setMenu] = useState(false)
  const [toast, setToast] = useState(true)
  const menuBox = { x: Math.round(size.w - 236), y: 330, w: 220, h: 164 }
  const toastBox = { x: 16, y: Math.round(size.h - 120), w: Math.round(size.w - 32), h: 64 }
  return (
    <div ref={page} className="fx-glasslab" style={{ background: FIELD }}>
      <Tiles />
      <section className="fx-glasslab__card">
        <h1>Liquid glass test</h1>
        <p>Press and hold, or drag, a switch. Open the menu. The toast shows at the bottom.</p>
        {(
          [
            ['called', 'Called out'],
            ['sfs', 'On the SFS team'],
            ['training', 'In Workday training'],
          ] as const
        ).map(([key, label]) => (
          <div key={key} className="fx-glasslab__row">
            <span>{label}</span>
            <GlassSwitch
              ariaLabel={label}
              checked={on[key]}
              onCheckedChange={(v) => setOn((cur) => ({ ...cur, [key]: v }))}
              activeColor="#cc0000"
              trackColor="#dcd8de"
              surface="#fbfafc"
              width={64}
              height={30}
            />
          </div>
        ))}
        <div className="fx-glasslab__row">
          <button type="button" onClick={() => setMenu((m) => !m)}>
            {menu ? 'Close the menu' : 'Open the menu'}
          </button>
          <button type="button" onClick={() => setToast((t) => !t)}>
            {toast ? 'Hide the toast' : 'Show the toast'}
          </button>
        </div>
      </section>
      {menu ? (
        <>
          <Glass
            optics={PANEL}
            brightnessInFilter
            width={menuBox.w}
            height={menuBox.h}
            radius={18}
            refract={<Behind {...menuBox} w={size.w} h={size.h} />}
            behind="#f3f2f5"
            style={{
              position: 'absolute',
              left: menuBox.x,
              top: menuBox.y,
              width: menuBox.w,
              height: menuBox.h,
              borderRadius: 18,
            }}
          />
          <div
            role="menu"
            className="fx-glasslab__menu"
            style={{ left: menuBox.x, top: menuBox.y, width: menuBox.w, height: menuBox.h }}
          >
            {['Add TM', 'Bring someone to the Floor', 'Bigger text'].map((label) => (
              <button key={label} type="button" role="menuitem" onClick={() => setMenu(false)}>
                {label}
              </button>
            ))}
          </div>
        </>
      ) : null}
      {toast ? (
        <>
          <Glass
            optics={PANEL}
            brightnessInFilter
            width={toastBox.w}
            height={toastBox.h}
            radius={20}
            refract={<Behind {...toastBox} w={size.w} h={size.h} />}
            behind="#f3f2f5"
            style={{
              position: 'absolute',
              left: toastBox.x,
              top: toastBox.y,
              width: toastBox.w,
              height: toastBox.h,
              borderRadius: 20,
            }}
          />
          <div
            role="status"
            className="fx-glasslab__toast"
            style={{ left: toastBox.x, top: toastBox.y, width: toastBox.w, height: toastBox.h }}
          >
            <span>Ren meal taken</span>
            <button type="button" onClick={() => setToast(false)}>
              Undo
            </button>
          </div>
        </>
      ) : null}
    </div>
  )
}
