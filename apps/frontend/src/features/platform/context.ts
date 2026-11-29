import { useOutletContext } from 'react-router-dom'

export interface PlatformContext {
  includeDemo: boolean
  setIncludeDemo: (value: boolean) => void
}

export const usePlatform = () => useOutletContext<PlatformContext>()
