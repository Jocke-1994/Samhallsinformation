import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react'
import { useFlaggLäge, useFlags } from './FeatureFlagsContext'
import {
  NY_DESIGN_KLASS,
  NY_DESIGN_NYCKEL,
  TEMA_NYCKEL,
  läsSparatTema,
  temafärg,
  valtTema,
  visatTema,
  ärMörkt,
  type Theme,
} from '../lib/tema'

export type { Theme } from '../lib/tema'

interface ThemeContextValue {
  /** Det valda temat (kan vara 'system'). */
  theme: Theme
  setTheme: (theme: Theme) => void
  /** Om det som visas just nu är mörkt, även när temat följer enheten. */
  mörkt: boolean
  nyDesign: boolean
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'dark',
  setTheme: () => {},
  mörkt: true,
  nyDesign: false,
})

const MÖRK_FRÅGA = '(prefers-color-scheme: dark)'

function lyssnaPåSystemet(vidÄndring: () => void) {
  const fråga = window.matchMedia?.(MÖRK_FRÅGA)
  fråga?.addEventListener('change', vidÄndring)
  return () => fråga?.removeEventListener('change', vidÄndring)
}

function systemetÄrMörkt(): boolean {
  return window.matchMedia?.(MÖRK_FRÅGA).matches ?? false
}

// Flaggan är känd först när den hämtats. Tills dess (och om hämtningen
// misslyckas) gäller samma läge som vid förra besöket, så att sidan inte
// byter färg vid varje laddning.
function useNyDesign(): boolean {
  const { ny_design } = useFlags()
  const { läge } = useFlaggLäge()
  const [förra] = useState(() => localStorage.getItem(NY_DESIGN_NYCKEL) === 'true')
  return läge === 'klar' ? ny_design : förra
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [sparat, setSparat] = useState<Theme | null>(läsSparatTema)
  const systemMörkt = useSyncExternalStore(lyssnaPåSystemet, systemetÄrMörkt)
  const nyDesign = useNyDesign()

  const theme = valtTema(sparat, nyDesign)
  const visat = visatTema(theme, systemMörkt)
  const mörkt = ärMörkt(visat)

  useLayoutEffect(() => {
    const html = document.documentElement
    html.setAttribute('data-theme', visat)
    html.classList.toggle('dark', mörkt)
  }, [visat, mörkt])

  useLayoutEffect(() => {
    document.documentElement.classList.toggle(NY_DESIGN_KLASS, nyDesign)
    localStorage.setItem(NY_DESIGN_NYCKEL, String(nyDesign))
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', temafärg('#7c3aed'))
  }, [nyDesign])

  function setTheme(t: Theme) {
    setSparat(t)
    localStorage.setItem(TEMA_NYCKEL, t)
    const w = window as Window & { gtag?: (...args: unknown[]) => void }
    w.gtag?.('event', 'theme_change', { theme: t })
  }

  return (
    <ThemeContext.Provider value={{ theme, setTheme, mörkt, nyDesign }}>
      {children}
    </ThemeContext.Provider>
  )
}

export function useTheme() {
  return useContext(ThemeContext)
}
