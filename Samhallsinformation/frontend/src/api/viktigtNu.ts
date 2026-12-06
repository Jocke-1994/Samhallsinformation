import { adminFetch, getToken } from './adminFetch'
import { felFranSvar, publikFetch } from './hamta'

export type ViktigtNuNiva = 'Bra att veta' | 'Viktigt' | 'Kritisk'

export const VIKTIGT_NU_NIVAER: ViktigtNuNiva[] = ['Bra att veta', 'Viktigt', 'Kritisk']

export interface ViktigtNuMeddelande {
  id: string
  niva: ViktigtNuNiva
  rubrik: string
  text: string
  kalla: string
  omrade: string
  lank: string
  visasFranUtc: string
  visasTillUtc: string
  updatedAt: string
}

export interface ViktigtNuAdminMeddelande extends ViktigtNuMeddelande {
  avslutadUtc: string | null
  skapadAv: string
  createdAt: string
}

export interface ViktigtNuRequest {
  niva: ViktigtNuNiva
  rubrik: string
  text: string
  kalla: string
  omrade: string
  lank: string
  visasFranUtc: string
  visasTillUtc: string
}

// Publik lista: bara pågående meddelanden, Kritisk först (sorterat av servern).
// Token skickas om den finns: med flaggan i läget "bara admin" får bara en
// inloggad admin några meddelanden.
export async function fetchViktigtNu(): Promise<ViktigtNuMeddelande[]> {
  const token = getToken()
  const res = await publikFetch('/api/viktigt-nu', {
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  })
  if (!res.ok) throw await felFranSvar(res, 'fetchViktigtNu')
  return res.json()
}

// Admin: alla meddelanden, även kommande och avslutade.
export async function fetchAdminViktigtNu(): Promise<ViktigtNuAdminMeddelande[]> {
  const res = await adminFetch('/api/admin/viktigt-nu')
  if (!res.ok) throw await felFranSvar(res, 'fetchAdminViktigtNu')
  return res.json()
}

export async function skapaViktigtNu(req: ViktigtNuRequest): Promise<ViktigtNuAdminMeddelande> {
  const res = await adminFetch('/api/admin/viktigt-nu', {
    method: 'POST',
    body: JSON.stringify(req),
  })
  if (!res.ok) throw await felFranSvar(res, 'skapaViktigtNu')
  return res.json()
}

export async function uppdateraViktigtNu(
  id: string,
  req: ViktigtNuRequest,
): Promise<ViktigtNuAdminMeddelande> {
  const res = await adminFetch(`/api/admin/viktigt-nu/${id}`, {
    method: 'PUT',
    body: JSON.stringify(req),
  })
  if (!res.ok) throw await felFranSvar(res, 'uppdateraViktigtNu')
  return res.json()
}

export async function avslutaViktigtNu(id: string): Promise<ViktigtNuAdminMeddelande> {
  const res = await adminFetch(`/api/admin/viktigt-nu/${id}/avsluta`, { method: 'POST' })
  if (!res.ok) throw await felFranSvar(res, 'avslutaViktigtNu')
  return res.json()
}
