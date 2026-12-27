import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { useTheme } from '../../context/ThemeContext'

// Delarna i formulären för Logga in, Glömt lösenordet och Välj nytt lösenord.

interface FaltProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'id'> {
  etikett: string
  onÄndra: (värde: string) => void
  /** Visas till höger om etiketten, t.ex. "Glömt lösenordet?". */
  bredvid?: ReactNode
}

export function Falt({ etikett, onÄndra, bredvid, ...input }: FaltProps) {
  const { nyDesign } = useTheme()
  const id = useId()
  return (
    <div>
      <div className="flex items-center justify-between mb-1.5">
        <label
          htmlFor={id}
          className={
            nyDesign
              ? 'text-[13px] font-semibold'
              : 'block text-sm font-medium text-slate-700 dark:text-slate-300'
          }
        >
          {etikett}
        </label>
        {bredvid}
      </div>
      {/* 16 px på mobil: med mindre text zoomar Safari in sidan när man trycker i fältet. */}
      <input
        {...input}
        id={id}
        onChange={(e) => onÄndra(e.target.value)}
        className={
          nyDesign
            ? 'w-full h-12 px-3 rounded-[10px] border border-slate-300 dark:border-slate-600 not-dark:bg-white dark:bg-slate-900 text-slate-900 text-base md:text-[15px] placeholder:text-[15px] not-dark:placeholder:text-slate-600 focus:outline-none focus:border-violet-600 focus:ring-1 focus:ring-violet-600 dark:focus:border-violet-400 dark:focus:ring-violet-400'
            : 'w-full px-3.5 py-2.5 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-900 dark:text-white placeholder-slate-400 text-sm focus:outline-none focus:ring-2 focus:ring-violet-500 focus:border-transparent'
        }
      />
    </div>
  )
}

export function Felruta({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="text-sm text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20 rounded-lg px-3.5 py-2.5"
    >
      {children}
    </p>
  )
}

export function Skicka({ laddar, children }: { laddar: boolean; children: ReactNode }) {
  const { nyDesign } = useTheme()
  return (
    <button
      type="submit"
      disabled={laddar}
      className={`w-full bg-violet-600 hover:bg-violet-700 disabled:opacity-60 text-white transition-colors mt-1 ${
        nyDesign
          ? 'h-12 rounded-xl text-[15px] font-semibold'
          : 'py-2.5 font-medium rounded-lg text-sm'
      }`}
    >
      {children}
    </button>
  )
}
