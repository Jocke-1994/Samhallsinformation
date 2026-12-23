import { useTheme } from '../../context/ThemeContext'
import type { Theme } from '../../lib/tema'

const ORDNING: Theme[] = ['system', 'light', 'dark']
const NAMN: Partial<Record<Theme, string>> = {
  system: 'Följer datorn',
  light: 'Ljust',
  dark: 'Mörkt',
}

/** Raden Utseende i menyerna: varje klick byter till nästa tema. */
export default function Utseende({ klass }: { klass: string }) {
  const { theme, setTheme } = useTheme()
  const nästa = ORDNING[(ORDNING.indexOf(theme) + 1) % ORDNING.length]
  return (
    <button type="button" onClick={() => setTheme(nästa)} className={klass}>
      <span className="flex justify-between gap-2">
        Utseende <span className="text-slate-500">{NAMN[theme]}</span>
      </span>
    </button>
  )
}
