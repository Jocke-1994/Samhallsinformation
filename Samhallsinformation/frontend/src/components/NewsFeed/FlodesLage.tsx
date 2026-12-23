import type { ServerFlode } from '../../hooks/useServerFlode'

// Meddelanden och knappar för flöden som hämtas från servern (Mitt flöde och
// Sparat), i dagens flöde och på startsidan på dator.

export function OkantListaMeddelande({
  text,
  onForsokIgen,
}: {
  text: string
  onForsokIgen: () => void
}) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 py-6 px-4 text-center">
      <p className="text-slate-600 dark:text-slate-300 text-sm">{text}</p>
      <button
        onClick={onForsokIgen}
        className="px-4 py-2 bg-violet-600 hover:bg-violet-500 text-white text-sm font-semibold rounded-xl transition-colors"
      >
        Försök igen
      </button>
    </div>
  )
}

export function LaddaFler({ flode }: { flode: ServerFlode }) {
  return (
    <div className="flex flex-col items-center gap-2 py-4">
      {flode.merFel && (
        <p role="alert" className="text-slate-500 text-sm">
          Vi kunde inte hämta fler händelser just nu.
        </p>
      )}
      <button
        onClick={flode.hamtaFler}
        disabled={flode.hamtarFler}
        className="px-5 py-2.5 bg-white dark:bg-slate-800 border border-violet-200 text-violet-600 hover:bg-violet-50 dark:hover:bg-slate-700 disabled:opacity-60 text-sm font-semibold rounded-xl transition-colors"
      >
        {flode.hamtarFler ? 'Hämtar...' : flode.merFel ? 'Försök igen' : 'Ladda fler'}
      </button>
    </div>
  )
}
