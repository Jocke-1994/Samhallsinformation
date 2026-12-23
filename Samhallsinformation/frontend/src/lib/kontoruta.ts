// Rutan "Vill du ha ett eget flöde?" för besökare. Stängs den är den borta i 30
// dagar i den webbläsaren.
const NYCKEL = 'si_kontoruta_dold'
const DAGAR_30 = 30 * 24 * 60 * 60_000

export function ärKontorutaDold(): boolean {
  try {
    const när = Number(localStorage.getItem(NYCKEL))
    return när > 0 && Date.now() - när < DAGAR_30
  } catch {
    return false
  }
}

export function döljKontoruta(): void {
  try {
    localStorage.setItem(NYCKEL, String(Date.now()))
  } catch {
    /* privat läge: döljs bara för sidvisningen */
  }
}
