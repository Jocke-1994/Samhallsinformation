import { useEffect, useState } from 'react'

// Smalare än Tailwinds sm-brytpunkt (640 px), t.ex. en Samsung S24 (360 px).
// Används där mobil och dator ska få olika komponenter (t.ex. kort i stället
// för tabell), så att bara en av dem finns i DOM:en. Saknas matchMedia (jsdom
// i testerna) räknas skärmen som dator.
export const MOBIL_FRAGA = '(max-width: 639px)'

function matchar(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(MOBIL_FRAGA).matches
    : false
}

export function useArMobil(): boolean {
  const [arMobil, setArMobil] = useState(matchar)

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(MOBIL_FRAGA)
    const lyssna = () => setArMobil(mq.matches)
    lyssna()
    mq.addEventListener('change', lyssna)
    return () => mq.removeEventListener('change', lyssna)
  }, [])

  return arMobil
}
