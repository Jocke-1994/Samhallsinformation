import { adminFetch } from './adminFetch'
import { felFranSvar } from './hamta'
import type { AdminSection } from '../lib/adminNavigering'

// Bottenmenyn i adminpanelen på mobil, sparad på kontot. null = standardmenyn.

export async function fetchAdminBottenmeny(): Promise<AdminSection[] | null> {
  const res = await adminFetch('/api/user/adminmeny')
  if (!res.ok) throw await felFranSvar(res, 'fetchAdminBottenmeny')
  const data: { sidor: AdminSection[] | null } = await res.json()
  return data.sidor
}

export async function sparaAdminBottenmeny(
  sidor: AdminSection[] | null,
): Promise<AdminSection[] | null> {
  const res = await adminFetch('/api/user/adminmeny', {
    method: 'PUT',
    body: JSON.stringify({ sidor }),
  })
  if (!res.ok) throw await felFranSvar(res, 'sparaAdminBottenmeny')
  const data: { sidor: AdminSection[] | null } = await res.json()
  return data.sidor
}
