import { createContext, useContext } from 'react'
import { DEFAULT_LIMITS, type Limits } from './timer'

const LimitsContext = createContext<Limits>(DEFAULT_LIMITS)
export const LimitsProvider = LimitsContext.Provider
/** The timer limits in force, from Settings. */
export const useLimits = () => useContext(LimitsContext)
