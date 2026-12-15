// Läser innehållet i en JWT, enbart för visning och schemaläggning. Signaturen
// kontrolleras av backend, aldrig här.
//
// JWT använder base64url (- och _ i stället för + och /) och UTF-8. Rå atob()
// kastar på de tecknen och gör å, ä och ö i namn oläsliga.
export function lasJwt(token: string): Record<string, unknown> | null {
  try {
    const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const bytes = Uint8Array.from(atob(base64), (tecken) => tecken.charCodeAt(0))
    const innehall: unknown = JSON.parse(new TextDecoder().decode(bytes))
    return typeof innehall === 'object' && innehall !== null
      ? (innehall as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}
