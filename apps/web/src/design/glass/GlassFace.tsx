// A button's face as a real lens, with the press motion of the GlassSwitch example in
// samasante/liquid-glass (MIT License, https://github.com/samasante/liquid-glass): the same
// <Glass> lens, curves and timing as the switch's knob.
// biome-ignore-all lint/correctness/useExhaustiveDependencies: the motion values are created once and read through refs, as in the example
import {
  animateGlassValue,
  cubicBezier,
  deriveGlass,
  Glass,
  type GlassOptics,
  glassValue,
} from '@samasante/liquid-glass'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { SWITCH_BASE } from './GlassSwitch'

const EASE = cubicBezier(0.34, 1.36, 0.42, 1)
const SETTLE = cubicBezier(0.36, 0, 0.18, 1)
const EXPAND = { ease: EASE, duration: 0.26 }
const COLLAPSE = { ease: SETTLE, duration: 0.46 }
/** How long a tap holds the swell before it settles, as on the switch. */
const HOLD_MS = 290
/** Room around the button for the swell. */
const PAD = 10

const LENS: Partial<GlassOptics> = {
  ...SWITCH_BASE,
  depth: 0.35,
  curvature: 0.35,
  strength: 0.26,
  dispersion: 0.5,
  brightness: 0,
  specular: 1.4,
  sheenAngle: 30,
  sheen: 0.9,
  sheenWidth: 1.5,
  glow: 0.3,
  edgeShadow: '0 4px 12px rgba(20, 16, 22, 0.16)',
  restEdgeShadow: '0 2px 8px rgba(80, 20, 40, 0.1), 0 0 0 0.5px rgba(20, 16, 22, 0.1)',
}

/** Clear glass for most buttons, red glass for the main action. */
const TONES = {
  clear: { color: 'white', rest: 0.62, pressed: 0.12 },
  red: { color: 'rgb(212, 14, 30)', rest: 0.93, pressed: 0.6 },
} as const

/**
 * Drawn behind a button's icon or words: a capsule (or circle) of the library's glass. Pressed,
 * it swells into a clear lens and settles back on the switch's spring. It bends a light plate,
 * so on a white panel it reads as the panel seen through glass.
 */
export function GlassFace({ tone = 'clear' }: { tone?: keyof typeof TONES }) {
  const self = useRef<HTMLSpanElement | null>(null)
  const [box, setBox] = useState({ w: 0, h: 0, x: 0, y: 0, vw: 0, vh: 0, field: false })
  const t = TONES[tone]
  const mv = useMemo(() => {
    const w = glassValue(1)
    const h = glassValue(1)
    const grow = glassValue(1)
    const tint = glassValue(t.rest)
    const shadow = glassValue(0)
    return {
      w,
      h,
      grow,
      tint,
      shadow,
      lw: deriveGlass([w, grow], () => w.get() * grow.get()),
      lh: deriveGlass([h, grow], () => h.get() * (1 + (grow.get() - 1) * 1.4)),
      radius: deriveGlass([w, h, grow], () => (Math.min(w.get(), h.get()) * grow.get()) / 2),
      restShadow: deriveGlass([shadow], () => 1 - shadow.get()),
    }
  }, [])
  useLayoutEffect(() => {
    const button = self.current?.parentElement
    if (!button) return
    // In the header and the sidebar, which never scroll, the glass bends a copy of the color
    // field lined up with the real one behind it. Elsewhere it bends a light plate.
    const field = button.closest('.fx-shell__header, .fx-side') !== null
    const measure = () => {
      const w = button.offsetWidth
      const h = button.offsetHeight
      const r = button.getBoundingClientRect()
      const next = {
        w,
        h,
        x: Math.round(r.left),
        y: Math.round(r.top),
        vw: window.innerWidth,
        vh: window.innerHeight,
        field,
      }
      mv.w.set(w)
      mv.h.set(h)
      setBox((b) =>
        b.w === next.w && b.h === next.h && b.x === next.x && b.y === next.y && b.vw === next.vw
          ? b
          : next,
      )
    }
    measure()
    // Not in every test environment.
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    resize?.observe(button)
    if (field) resize?.observe(document.documentElement)
    let pressedAt = 0
    let settle: ReturnType<typeof setTimeout> | undefined
    // A wide button swells by the same few pixels as a small one, not by a share of its width.
    const swell = () => 1 + Math.min(0.12, 10 / Math.max(1, button.offsetWidth))
    const expand = () => {
      if ((button as HTMLButtonElement).disabled) return
      clearTimeout(settle)
      pressedAt = performance.now()
      animateGlassValue(mv.grow, swell(), EXPAND)
      animateGlassValue(mv.tint, t.pressed, EXPAND)
      animateGlassValue(mv.shadow, 1, EXPAND)
    }
    const collapse = () => {
      clearTimeout(settle)
      settle = setTimeout(
        () => {
          animateGlassValue(mv.grow, 1, COLLAPSE)
          animateGlassValue(mv.tint, t.rest, COLLAPSE)
          animateGlassValue(mv.shadow, 0, COLLAPSE)
        },
        Math.max(0, HOLD_MS - (performance.now() - pressedAt)),
      )
    }
    // Enter or Space presses it too: a click with no pointer behind it.
    const onClick = (event: MouseEvent) => {
      if (event.detail !== 0) return
      expand()
      collapse()
    }
    button.addEventListener('pointerdown', expand)
    button.addEventListener('pointerup', collapse)
    button.addEventListener('pointercancel', collapse)
    button.addEventListener('pointerleave', collapse)
    button.addEventListener('click', onClick)
    return () => {
      clearTimeout(settle)
      resize?.disconnect()
      button.removeEventListener('pointerdown', expand)
      button.removeEventListener('pointerup', collapse)
      button.removeEventListener('pointercancel', collapse)
      button.removeEventListener('pointerleave', collapse)
      button.removeEventListener('click', onClick)
    }
  }, [])
  const fullW = box.w + 2 * PAD
  const fullH = box.h + 2 * PAD
  return (
    <span ref={self} className="fx-face" aria-hidden="true">
      {box.w > 0 ? (
        <Glass
          optics={LENS}
          center={{ x: 0.5, y: 0.5 }}
          size={[mv.lw, mv.lh]}
          radius={mv.radius}
          unstable_lens={{
            tintColor: t.color,
            tintOpacity: mv.tint,
            shadowOpacity: mv.shadow,
            restShadowOpacity: mv.restShadow,
          }}
          filterResolution={2}
          behind="var(--glass-plate)"
          style={{ width: fullW, height: fullH, display: 'block' }}
          refract={
            box.field ? (
              <div
                style={{
                  position: 'absolute',
                  left: PAD - box.x,
                  top: PAD - box.y,
                  width: box.vw,
                  height: box.vh,
                  background: 'var(--field)',
                }}
              />
            ) : (
              <div style={{ position: 'absolute', inset: 0, background: 'var(--glass-plate)' }} />
            )
          }
        />
      ) : null}
    </span>
  )
}
