// Vilket tema som visas, och om den nya designen (flaggan ny_design) är på.
// index.html gör samma uträkning före React för att undvika att sidan blinkar
// till i fel färg. Ändras reglerna här ska de ändras där också
// (tema-ny-design.test.tsx kör båda och jämför).

export type Theme = 'true-black' | 'dark' | 'tan' | 'light' | 'system'
export type VisatTema = Exclude<Theme, 'system'>

export const TEMA_NYCKEL = 'theme'
export const NY_DESIGN_NYCKEL = 'si_ny_design'
export const NY_DESIGN_KLASS = 'ny-design'

const TEMAFÄRG_NY = '#274766'

const GILTIGA: Theme[] = ['true-black', 'dark', 'tan', 'light', 'system']

export function läsSparatTema(): Theme | null {
  const sparat = localStorage.getItem(TEMA_NYCKEL)
  return GILTIGA.includes(sparat as Theme) ? (sparat as Theme) : null
}

// Nya designen har tre val: ljust, mörkt och "följer enheten". Ett äldre val
// översätts bara när det visas. Det sparade värdet rörs inte, så att det
// gäller igen om flaggan slås av.
export function valtTema(sparat: Theme | null, nyDesign: boolean): Theme {
  if (!nyDesign) return sparat ?? 'dark'
  if (sparat === null) return 'system'
  if (sparat === 'true-black') return 'dark'
  if (sparat === 'tan') return 'light'
  return sparat
}

export function visatTema(valt: Theme, systemMörkt: boolean): VisatTema {
  if (valt === 'system') return systemMörkt ? 'dark' : 'light'
  return valt
}

export function ärMörkt(tema: VisatTema): boolean {
  return tema === 'dark' || tema === 'true-black'
}

// Färgen på webbläsarens ram på mobilen.
export function temafärg(standard: string): string {
  return document.documentElement.classList.contains(NY_DESIGN_KLASS) ? TEMAFÄRG_NY : standard
}
