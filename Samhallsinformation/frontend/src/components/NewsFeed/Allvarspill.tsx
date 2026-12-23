import type { CanonicalEvent } from '../../types'

const STIL: Partial<Record<CanonicalEvent['severity'], string>> = {
  Kritisk: 'text-red-800 bg-red-100 dark:text-red-200 dark:bg-red-950',
  Viktigt: 'text-amber-800 bg-amber-100 dark:text-amber-300 dark:bg-amber-950',
}

/** "Viktigt" eller "Kritisk". Allt annat har inget märke. */
export default function Allvarspill({ allvar }: { allvar: CanonicalEvent['severity'] }) {
  if (!STIL[allvar]) return null
  return (
    <span
      className={`shrink-0 text-[11px] font-semibold px-2.5 py-[3px] rounded-full ${STIL[allvar]}`}
    >
      {allvar}
    </span>
  )
}
