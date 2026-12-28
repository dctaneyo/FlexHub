import { createContext, type ReactNode, useContext } from 'react'
import { GlassFace } from './GlassFace'

/** Inside a group, buttons share the group's one capsule of glass instead of each having one. */
const InGroup = createContext(false)

export const useInGlassGroup = () => useContext(InGroup)

/** The group's glass, drawn first inside it, then its buttons, which have none of their own. */
export function GlassGroupFace({ children }: { children: ReactNode }) {
  return (
    <InGroup.Provider value={true}>
      <GlassFace />
      {children}
    </InGroup.Provider>
  )
}
