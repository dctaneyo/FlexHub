// The highlight behind the chosen tab or option as a real lens, built the way the GlassSwitch example in
// samasante/liquid-glass (MIT License, https://github.com/samasante/liquid-glass) builds its knob:
// the same <Glass> lens, motion values, curves and wobble.
// biome-ignore-all lint/correctness/useExhaustiveDependencies: the motion values are created once and read through refs, as in the example
import {
  animateGlassValue,
  cubicBezier,
  deriveGlass,
  Glass,
  type GlassOptics,
  glassValue,
  useLensWobble,
} from '@samasante/liquid-glass'
import { useLayoutEffect, useMemo, useRef, useState } from 'react'
import { SWITCH_BASE } from './GlassSwitch'
import { useLiquidGlass } from './glassSetting'

// The switch's motion: an overshoot for the move and the swell, a clean ease-out to settle.
const EASE = cubicBezier(0.34, 1.36, 0.42, 1)
const SETTLE = cubicBezier(0.36, 0, 0.18, 1)
const MOVE = { ease: EASE, duration: 0.52 }
const EXPAND = { ease: EASE, duration: 0.26 }
const COLLAPSE = { ease: SETTLE, duration: 0.46 }
/** Room around the tabs, so the lens can swell past the edge one without being cut off. */
const PAD = 30

/** Resizes come in a burst while the sidebar slides open; the lens is placed once they stop. */
const QUIET_MS = 90
/** Lens sizes in 4px steps: a handful of shapes for the library to work out, not one a frame. */
const step = (px: number) => Math.round(px / 4) * 4

const LENS: Partial<GlassOptics> = {
  ...SWITCH_BASE,
  // A smaller map than the switch's: it is redrawn when the lens swells.
  mapSize: 128,
  depth: 0.4,
  curvature: 0.35,
  strength: 0.3,
  dispersion: 0.55,
  brightness: 0,
  // A soft highlight: a strong one shows the steps of the small map at the top edge.
  specular: 0.6,
  sheenAngle: 30,
  sheen: 0.45,
  sheenWidth: 1,
  glow: 0.35,
  edgeShadow: '0 4px 14px rgba(20, 16, 22, 0.16)',
  restEdgeShadow: '0 1px 4px rgba(20, 16, 22, 0.14), 0 0 0 0.5px rgba(20, 16, 22, 0.06)',
}

interface Frame {
  /** The tabs' box on the screen, for lining the copy of the background up under it. */
  left: number
  top: number
  w: number
  h: number
  vw: number
  vh: number
}

/**
 * The highlight behind the current tab. At rest it is a white capsule. When the screen changes
 * it turns into a clear lens that bends the background, swells, slides to the new tab with the
 * switch's overshoot and wobble, and settles back to white. The tabs stay crisp on top.
 */
export function GlassChoiceLens({
  index,
  vertical = false,
  veil,
  item = '.fx-tab',
}: {
  index: number
  /** The choices it moves between, inside its parent. */
  item?: string
  /** The sidebar moves it up and down; a bar or a set of options, side to side. */
  vertical?: boolean
  /** The tint the tabs sit on, laid over the copy of the background. */
  veil: string
}) {
  const on = useLiquidGlass()
  const [frame, setFrame] = useState<Frame>({ left: 0, top: 0, w: 0, h: 0, vw: 0, vh: 0 })
  const mv = useMemo(() => {
    const x = glassValue(0)
    const y = glassValue(0)
    const w = glassValue(1)
    const h = glassValue(1)
    const fullW = glassValue(1)
    const fullH = glassValue(1)
    const grow = glassValue(1)
    const tint = glassValue(1)
    const shadow = glassValue(0)
    const stretch = glassValue(0)
    return {
      x,
      y,
      w,
      h,
      fullW,
      fullH,
      grow,
      tint,
      shadow,
      stretch,
      cx: deriveGlass([x, fullW], () => (x.get() + PAD) / fullW.get()),
      cy: deriveGlass([y, fullH], () => (y.get() + PAD) / fullH.get()),
      // Squash and stretch across the way it moves, as the switch's knob does.
      lw: deriveGlass([w, grow, stretch], () =>
        step(w.get() * grow.get() * (vertical ? 1 + 0.4 * stretch.get() : 1 - 0.2 * stretch.get())),
      ),
      lh: deriveGlass([h, grow, stretch], () =>
        step(h.get() * grow.get() * (vertical ? 1 - 0.2 * stretch.get() : 1 + 0.4 * stretch.get())),
      ),
      radius: deriveGlass([w, h, grow], () => step(Math.min(w.get(), h.get()) * grow.get()) / 2),
      restShadow: deriveGlass([shadow], () => 1 - shadow.get()),
    }
  }, [])
  const holdRef = useRef(0)
  const kickRef = useRef<() => void>(() => {})
  useLensWobble(vertical ? mv.y : mv.x, mv.stretch, holdRef, kickRef)
  const placed = useRef(false)
  // The tabs are this element's parent. Found through it, since a parent's ref is not set yet
  // when a child's first layout effect runs.
  const self = useRef<HTMLSpanElement | null>(null)
  const collapseTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useLayoutEffect(() => {
    const bar = self.current?.parentElement
    if (!bar || !on) return
    const measure = (animate: boolean) => {
      const link = bar.querySelectorAll<HTMLElement>(item)[index]
      const rect = bar.getBoundingClientRect()
      setFrame({
        left: rect.left,
        top: rect.top,
        w: rect.width,
        h: rect.height,
        vw: window.innerWidth,
        vh: window.innerHeight,
      })
      mv.fullW.set(rect.width + 2 * PAD)
      mv.fullH.set(rect.height + 2 * PAD)
      if (!link) return
      const to = {
        x: link.offsetLeft + link.offsetWidth / 2,
        y: link.offsetTop + link.offsetHeight / 2,
        w: link.offsetWidth,
        h: link.offsetHeight,
      }
      const still =
        !animate ||
        !placed.current ||
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      placed.current = true
      if (still) {
        mv.x.set(to.x)
        mv.y.set(to.y)
        mv.w.set(to.w)
        mv.h.set(to.h)
        return
      }
      // A tap on a switch: swell into a lens, slide over, then settle back to white.
      animateGlassValue(mv.x, to.x, MOVE)
      animateGlassValue(mv.y, to.y, MOVE)
      animateGlassValue(mv.w, to.w, MOVE)
      animateGlassValue(mv.h, to.h, MOVE)
      animateGlassValue(mv.grow, 1.18, EXPAND)
      animateGlassValue(mv.tint, 0, EXPAND)
      animateGlassValue(mv.shadow, 1, EXPAND)
      holdRef.current = 0.175
      kickRef.current()
      clearTimeout(collapseTimer.current)
      collapseTimer.current = setTimeout(() => {
        holdRef.current = 0
        animateGlassValue(mv.grow, 1, COLLAPSE)
        animateGlassValue(mv.tint, 1, COLLAPSE)
        animateGlassValue(mv.shadow, 0, COLLAPSE)
      }, 290)
    }
    measure(true)
    let quiet: ReturnType<typeof setTimeout> | undefined
    const onWindow = () => {
      clearTimeout(quiet)
      quiet = setTimeout(() => measure(false), QUIET_MS)
    }
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(onWindow)
    resize?.observe(bar)
    window.addEventListener('resize', onWindow)
    return () => {
      clearTimeout(quiet)
      resize?.disconnect()
      window.removeEventListener('resize', onWindow)
    }
  }, [index, on])
  useLayoutEffect(() => () => clearTimeout(collapseTimer.current), [])

  if (!on) return null
  const fullW = frame.w + 2 * PAD
  // Off a tab (Settings), the lens is kept but not drawn, so it is there to slide from later.
  const fullH = frame.h + 2 * PAD
  return (
    <span
      ref={self}
      className="fx-choice-lens"
      aria-hidden="true"
      data-off={index < 0 ? 'true' : undefined}
    >
      <Glass
        optics={LENS}
        center={{ x: mv.cx, y: mv.cy }}
        size={[mv.lw, mv.lh]}
        radius={mv.radius}
        unstable_lens={{
          tintColor: 'white',
          tintOpacity: mv.tint,
          shadowOpacity: mv.shadow,
          restShadowOpacity: mv.restShadow,
        }}
        behind="transparent"
        style={{ width: fullW, height: fullH, display: 'block' }}
        refract={
          // What is behind the tabs: the page's color field, lined up with the real one, under
          // the same tint as the bar.
          <div
            style={{
              position: 'absolute',
              left: PAD - frame.left,
              top: PAD - frame.top,
              width: frame.vw,
              height: frame.vh,
              background: 'var(--field)',
            }}
          >
            <div style={{ position: 'absolute', inset: 0, background: veil }} />
          </div>
        }
      />
    </span>
  )
}
