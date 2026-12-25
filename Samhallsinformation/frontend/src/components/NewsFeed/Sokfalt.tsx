import { useState } from 'react'
import { SOK_PLATSHÅLLARE } from '../../lib/sok'

interface Props {
  /** Det som är sökt just nu. Byt `key` när det ändras utifrån. */
  sökt: string
  onSök: (ord: string) => void
  vy: 'mobil' | 'dator'
}

const UTSEENDE = {
  mobil:
    'h-12 pl-1 pr-3.5 gap-1 rounded-xl border not-dark:bg-white dark:bg-slate-900 not-dark:border-slate-200 dark:border-slate-700 text-slate-600',
  dator:
    'flex-1 max-w-[520px] h-10 pl-1 pr-3 rounded-[10px] border-2 dark:bg-slate-800 text-slate-500 not-dark:focus-within:bg-white',
}

/** Sökrutan. Söker när man trycker på Enter, på tangentbordets sökknapp eller på luppen. */
export default function Sokfalt({ sökt, onSök, vy }: Props) {
  const [text, setText] = useState(sökt)
  return (
    <form
      role="search"
      onSubmit={(e) => {
        e.preventDefault()
        const ord = text.trim().replace(/\s+/g, ' ')
        if (!ord) return
        // Fäller ihop tangentbordet på mobil, så att träffarna syns.
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
        onSök(ord)
      }}
      className={`flex items-center focus-within:border-violet-600 ${UTSEENDE[vy]} ${
        vy === 'dator' && !sökt ? 'border-transparent not-dark:bg-slate-100' : ''
      } ${vy === 'dator' && sökt ? 'border-violet-600 not-dark:bg-white' : ''}`}
    >
      <button
        type="submit"
        aria-label="Sök"
        className={`shrink-0 flex items-center justify-center ${vy === 'mobil' ? 'w-10 h-11' : 'w-9 h-9'}`}
      >
        <svg
          width={vy === 'mobil' ? 20 : 18}
          height={vy === 'mobil' ? 20 : 18}
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="6" />
          <path d="M20 20l-4.5-4.5" />
        </svg>
      </button>
      {/* 16 px på mobil: med mindre text zoomar Safari in sidan när man trycker i fältet. */}
      <input
        type="search"
        enterKeyHint="search"
        maxLength={100}
        autoComplete="off"
        value={text}
        onChange={(e) => setText(e.target.value)}
        aria-label={SOK_PLATSHÅLLARE}
        placeholder={SOK_PLATSHÅLLARE}
        className={`flex-1 min-w-0 h-full bg-transparent outline-none text-slate-900 ${
          vy === 'mobil'
            ? 'text-base placeholder:text-[15px] placeholder:text-slate-600'
            : 'text-[15px] placeholder:text-slate-500'
        }`}
      />
    </form>
  )
}
