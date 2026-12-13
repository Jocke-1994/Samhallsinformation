import { useEffect, useState } from 'react'

// Smalare än Tailwinds sm-brytpunkt (640 px), t.ex. en Samsung S24 (360 px).
// Används där mobil och dator ska få olika komponenter (t.ex. kort i stället
// för tabell), så att bara en av dem finns i DOM:en. Saknas matchMedia (jsdom
// i testerna) räknas skärmen som dator.
export const MOBIL_FRAGA = '(max-width: 639px)'
// Smalare än md (768 px): där sidomenyn i adminpanelen är dold.
export const SMAL_FRAGA = '(max-width: 767px)'

function matchar(fråga: string): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia(fråga).matches
    : false
}

export function useArMobil(fråga: string = MOBIL_FRAGA): boolean {
  const [arMobil, setArMobil] = useState(() => matchar(fråga))

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia(fråga)
    const lyssna = () => setArMobil(mq.matches)
    lyssna()
    mq.addEventListener('change', lyssna)
    return () => mq.removeEventListener('change', lyssna)
  }, [fråga])

  return arMobil
}
