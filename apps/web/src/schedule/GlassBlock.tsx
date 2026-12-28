// A timeline block as a real lens, with the knob motion of the GlassSwitch example in
// samasante/liquid-glass (MIT License, https://github.com/samasante/liquid-glass).
// biome-ignore-all lint/correctness/useExhaustiveDependencies: the motion values are created once and read through refs, as in the example
import {
  animateGlassValue,
  cubicBezier,
  deriveGlass,
  Glass,
  type GlassOptics,
  glassValue,
} from '@samasante/liquid-glass'
import { type CSSProperties, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { SWITCH_BASE } from '../design/glass/GlassSwitch'

const EASE = cubicBezier(0.34, 1.36, 0.42, 1)
const SETTLE = cubicBezier(0.36, 0, 0.18, 1)
const EXPAND = { ease: EASE, duration: 0.26 }
const COLLAPSE = { ease: SETTLE, duration: 0.46 }
const HOLD_MS = 290
const CENTER = { x: 0.5, y: 0.5 }

const LENS: Partial<GlassOptics> = {
  ...SWITCH_BASE,
  // A small map, drawn once: the swell and the stretch are a transform, not a new map.
  mapSize: 128,
  depth: 0.5,
  curvature: 0.4,
  strength: 0.32,
  dispersion: 0.6,
  brightness: 0,
  specular: 1.3,
  sheenAngle: 30,
  sheen: 0.8,
  sheenWidth: 1.2,
  glow: 0.25,
  edgeShadow: '0 4px 12px rgba(20, 16, 22, 0.22)',
  restEdgeShadow: '0 1px 3px rgba(20, 16, 22, 0.2), 0 0 0 0.5px rgba(20, 16, 22, 0.18)',
}

/** Dark glass for a break, red for a meal, grey once taken, amber while out. */
const TINTS = {
  break: { color: 'rgb(28, 22, 32)', rest: 0.8 },
  meal: { color: 'rgb(212, 14, 30)', rest: 0.84 },
  taken: { color: 'rgb(120, 114, 126)', rest: 0.55 },
  'meal-taken': { color: 'rgb(214, 60, 72)', rest: 0.45 },
  out: { color: 'rgb(232, 170, 60)', rest: 0.9 },
} as const
export type BlockTint = keyof typeof TINTS

/**
 * Drawn behind a block's mark while it is held: a lens of tinted glass that bends a copy of the
 * shift line under it. It swells into a clearer lens as it appears, stretches with the speed it is
 * moved at, and settles back on the switch's spring when it is let go. Only one is ever drawn, so
 * a day of blocks stays quick.
 */
export function GlassBlock({
  tint,
  shift,
  away,
  at,
  onSettled,
}: {
  tint: BlockTint
  /** Where the row's shift line runs, as the timeline places it. */
  shift: CSSProperties | null
  away: boolean
  /** Changes as the block is dragged, so the copy of the line under it follows. */
  at: number
  /** Called once it has settled after being let go, so the block can go back to plain glass. */
  onSettled: () => void
}) {
  const self = useRef<HTMLSpanElement | null>(null)
  const [box, setBox] = useState({ w: 0, h: 0, x: 0, y: 0, tw: 0, th: 0 })
  const t = TINTS[tint]
  const settled = useRef(onSettled)
  settled.current = onSettled
  const mv = useMemo(() => {
    const grow = glassValue(1)
    const clear = glassValue(0)
    const stretch = glassValue(0)
    const shadow = glassValue(0)
    // The size as motion values, so the library draws a lens; set once when it is measured.
    const w = glassValue(1)
    const h = glassValue(1)
    return {
      w,
      h,
      radius: deriveGlass([h], () => h.get() / 2),
      grow,
      clear,
      stretch,
      shadow,
      tintOpacity: deriveGlass([clear], () => t.rest * (1 - 0.6 * clear.get())),
      restShadow: deriveGlass([shadow], () => 1 - shadow.get()),
    }
  }, [])
  // The swell and the stretch go straight to the element's transform, with no re-render.
  useLayoutEffect(() => {
    const apply = () => {
      const el = self.current
      if (!el) return
      const g = mv.grow.get()
      const st = mv.stretch.get()
      el.style.transform = `scale(${(1 + (g - 1) * 0.6 + st).toFixed(4)}, ${(g * (1 - 0.5 * st)).toFixed(4)})`
    }
    const offs = [mv.grow, mv.stretch].map((v) => v.on('change', apply))
    apply()
    return () => {
      for (const off of offs) off()
    }
  }, [])
  const measure = () => {
    const block = self.current?.parentElement
    const track = block?.parentElement
    if (!block || !track) return
    const next = {
      w: block.offsetWidth,
      h: block.offsetHeight,
      x: block.offsetLeft,
      y: block.offsetTop - block.offsetHeight / 2,
      tw: track.clientWidth,
      th: track.clientHeight,
    }
    mv.w.set(next.w)
    mv.h.set(next.h)
    setBox((b) =>
      b.w === next.w && b.h === next.h && b.x === next.x && b.y === next.y && b.tw === next.tw
        ? b
        : next,
    )
  }
  useLayoutEffect(measure, [at])
  useLayoutEffect(() => {
    const block = self.current?.parentElement
    if (!block) return
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    resize?.observe(block)
    let pressedAt = 0
    let settle: ReturnType<typeof setTimeout> | undefined
    let last = { x: 0, t: performance.now() }
    // It appears on the press itself, so it swells at once.
    pressedAt = performance.now()
    animateGlassValue(mv.grow, 1.3, EXPAND)
    animateGlassValue(mv.clear, 1, EXPAND)
    animateGlassValue(mv.shadow, 1, EXPAND)
    // Wider and flatter the faster it is moved, easing off as it slows.
    const move = (event: PointerEvent) => {
      if (event.buttons === 0) return
      const dt = Math.max(1, event.timeStamp - last.t)
      const speed = Math.abs(event.clientX - last.x) / dt
      last = { x: event.clientX, t: event.timeStamp }
      animateGlassValue(mv.stretch, Math.min(0.35, speed * 0.18), { ease: SETTLE, duration: 0.18 })
    }
    const collapse = () => {
      clearTimeout(settle)
      animateGlassValue(mv.stretch, 0, COLLAPSE)
      settle = setTimeout(
        () => {
          animateGlassValue(mv.grow, 1, COLLAPSE)
          animateGlassValue(mv.clear, 0, COLLAPSE)
          animateGlassValue(mv.shadow, 0, {
            ...COLLAPSE,
            onComplete: () => settled.current(),
          })
        },
        Math.max(0, HOLD_MS - (performance.now() - pressedAt)),
      )
    }
    block.addEventListener('pointermove', move)
    block.addEventListener('pointerup', collapse)
    // A release so quick it came before this lens appeared still settles it.
    window.addEventListener('pointerup', collapse)
    block.addEventListener('pointercancel', collapse)
    return () => {
      clearTimeout(settle)
      resize?.disconnect()
      block.removeEventListener('pointermove', move)
      block.removeEventListener('pointerup', collapse)
      window.removeEventListener('pointerup', collapse)
      block.removeEventListener('pointercancel', collapse)
    }
  }, [])
  return (
    <span ref={self} className="fx-face fx-face--block" aria-hidden="true">
      {box.w > 0 ? (
        <Glass
          optics={LENS}
          center={CENTER}
          size={[mv.w, mv.h]}
          radius={mv.radius}
          unstable_lens={{
            tintColor: t.color,
            tintOpacity: mv.tintOpacity,
            shadowOpacity: mv.shadow,
            restShadowOpacity: mv.restShadow,
          }}
          // While it is held and moving, Safari draws the bent line again each frame.
          live
          behind="var(--glass-plate)"
          style={{ width: box.w, height: box.h, display: 'block' }}
          refract={
            // The row as it is under the block: the pane's colour and the shift line.
            <div
              style={{
                position: 'absolute',
                left: -box.x,
                top: -box.y,
                width: box.tw,
                height: box.th,
                background: 'var(--glass-plate)',
              }}
            >
              {shift ? (
                <span
                  className="fx-timeline__shift"
                  data-away={away ? 'true' : undefined}
                  style={shift}
                />
              ) : null}
            </div>
          }
        />
      ) : null}
    </span>
  )
}
