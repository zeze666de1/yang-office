import { createContext, useContext, type ReactNode } from 'react'

type Face = { name: string; portrait: (className?: string) => ReactNode }

/** Let a hosting view theme a local employee without changing their saved chat identity. */
export const BotFaceContext = createContext<ReadonlyMap<string, Face> | null>(null)

export function useBotFace(id?: string, hostId?: string) {
  const faces = useContext(BotFaceContext)
  return id && hostId === 'local' ? faces?.get(id) : undefined
}
