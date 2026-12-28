import { type ReactNode, useId } from 'react'
import { GlassSwitch } from './glass/GlassSwitch'
import { useLiquidGlass } from './glass/glassSetting'
import './switch.css'

export interface SwitchProps {
  label: ReactNode
  checked: boolean
  onChange: (next: boolean) => void
  disabled?: boolean
}

/**
 * An on/off setting that takes effect immediately. The knob is liquid glass: pressed, dragged
 * or tapped, it swells into a lens that bends the track under it, then settles back.
 */
export function Switch({ label, checked, onChange, disabled = false }: SwitchProps) {
  const id = useId()
  const glass = useLiquidGlass()
  return (
    <div className="fx-switch" data-disabled={disabled ? 'true' : undefined}>
      {/* Tapping the words reaches the switch, so they toggle it with the same animation. */}
      <label htmlFor={id} className="fx-switch__label">
        {label}
      </label>
      {glass ? (
        <GlassSwitch
          id={id}
          checked={checked}
          onCheckedChange={onChange}
          disabled={disabled}
          trackColor="var(--switch-track)"
          activeColor="var(--spruce)"
          surface="var(--sheet)"
          width={64}
          height={30}
        />
      ) : (
        // Liquid glass off on this device: a plain switch that slides.
        <button
          id={id}
          type="button"
          role="switch"
          aria-checked={checked}
          disabled={disabled}
          className="fx-switch__plain"
          onClick={() => onChange(!checked)}
        >
          <span className="fx-switch__knob" />
        </button>
      )}
    </div>
  )
}
