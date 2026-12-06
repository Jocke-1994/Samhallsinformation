import type { ViktigtNuMeddelande, ViktigtNuNiva } from '../api/viktigtNu'

// Färger per nivå, samma som flödets nivåpiller.
export const NIVA_STIL: Record<ViktigtNuNiva, { kort: string; pill: string }> = {
  Kritisk: {
    kort: 'bg-red-50 border-red-200 dark:bg-red-950/40 dark:border-red-900',
    pill: 'bg-red-100 text-red-700 dark:bg-red-900/60 dark:text-red-200',
  },
  Viktigt: {
    kort: 'bg-amber-50 border-amber-200 dark:bg-amber-950/40 dark:border-amber-900',
    pill: 'bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-200',
  },
  'Bra att veta': {
    kort: 'bg-sky-50 border-sky-200 dark:bg-sky-950/40 dark:border-sky-900',
    pill: 'bg-sky-100 text-sky-700 dark:bg-sky-900/60 dark:text-sky-200',
  },
}

export const VIKTIGT_NU_QUERY_KEY = ['viktigt-nu'] as const

// Dolda meddelanden sparas i webbläsaren, för besökare som inloggade.
const DOLDA_NYCKEL = 'si_viktigt_nu_dolda'

export function läsDolda(): string[] {
  try {
    const rå = JSON.parse(localStorage.getItem(DOLDA_NYCKEL) ?? '[]')
    return Array.isArray(rå) ? rå.filter((x): x is string => typeof x === 'string') : []
  } catch {
    return []
  }
}

// Sparar bara id:n som fortfarande visas, så listan inte växer för evigt.
export function sparaDolda(dolda: string[], aktivaId: string[]): void {
  const kvar = dolda.filter((id) => aktivaId.includes(id))
  try {
    localStorage.setItem(DOLDA_NYCKEL, JSON.stringify(kvar))
  } catch {
    /* privat läge: döljs bara för sidvisningen */
  }
}

// Kritisk går aldrig att dölja, och visas i det röda fältet överst i stället
// för i listan.
export function delaUpp(
  meddelanden: ViktigtNuMeddelande[],
  dolda: string[],
): { kritiska: ViktigtNuMeddelande[]; övriga: ViktigtNuMeddelande[] } {
  return {
    kritiska: meddelanden.filter((m) => m.niva === 'Kritisk'),
    övriga: meddelanden.filter((m) => m.niva !== 'Kritisk' && !dolda.includes(m.id)),
  }
}

// Bara http(s)-länkar renderas som länk; servern kräver redan https, det här
// är ett skyddsnät om något annat skulle slinka igenom.
export function säkerLänk(lank: string): string | null {
  try {
    const url = new URL(lank)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null
  } catch {
    return null
  }
}

export function formatKortDatum(iso: string): string {
  return new Date(iso).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short' })
}

export function formatKlockslag(iso: string): string {
  return new Date(iso).toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit' })
}
