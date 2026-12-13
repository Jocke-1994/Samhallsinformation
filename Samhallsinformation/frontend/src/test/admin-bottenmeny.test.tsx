import { describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'

import AdminBottenmeny from '../components/Admin/AdminBottenmeny'

// Menyn längst ned i adminpanelen på mobil: fyra fasta sidor + Mer, röda
// siffror per sida och en prick på Mer när en sida där har något att hantera.

function rendera(props: Partial<Parameters<typeof AdminBottenmeny>[0]> = {}) {
  const onVälj = vi.fn()
  const onMer = vi.fn()
  render(
    <AdminBottenmeny
      aktiv="oversikt"
      roll="Admin"
      märken={{}}
      merÖppen={false}
      onVälj={onVälj}
      onMer={onMer}
      {...props}
    />,
  )
  return { onVälj, onMer }
}

describe('AdminBottenmeny', () => {
  it('Admin: Översikt, Just nu, Källor, Support och Mer sist', () => {
    rendera()
    const namn = screen.getAllByRole('button').map((b) => b.textContent)
    expect(namn).toEqual(['Översikt', 'Just nu', 'Källor', 'Support', 'Mer'])
  })

  it('Support ser bara sina egna sidor, och Mer', () => {
    rendera({ roll: 'Support', aktiv: 'support-inbox' })
    const namn = screen.getAllByRole('button').map((b) => b.textContent)
    expect(namn).toEqual(['Support', 'Användare', 'Sök', 'Mer'])
  })

  it('markerar aktuell sida', () => {
    rendera({ aktiv: 'kallor' })
    expect(screen.getByRole('button', { name: 'Källor' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Översikt' })).not.toHaveAttribute('aria-current')
  })

  it('visar röd siffra med antal, och inget märke vid 0', () => {
    rendera({ märken: { kallor: 2, 'support-inbox': 0 } })
    expect(screen.getByRole('button', { name: 'Källor, 2 att hantera' })).toHaveTextContent('2')
    expect(screen.getByRole('button', { name: 'Support' })).toBeInTheDocument()
  })

  it('prick på Mer när en sida under Mer har något att hantera', () => {
    rendera({ märken: { felsökning: 1 } })
    expect(screen.getByRole('button', { name: 'Mer, något att hantera' })).toBeInTheDocument()
  })

  it('ingen prick på Mer för sidor som redan finns i menyn', () => {
    rendera({ märken: { kallor: 3 } })
    expect(screen.getByRole('button', { name: 'Mer' })).toBeInTheDocument()
  })

  it('tryck väljer sida, Mer öppnar sidomenyn', async () => {
    const { onVälj, onMer } = rendera()
    await userEvent.click(screen.getByRole('button', { name: 'Just nu' }))
    expect(onVälj).toHaveBeenCalledWith('viktigt-nu')
    await userEvent.click(screen.getByRole('button', { name: 'Mer' }))
    expect(onMer).toHaveBeenCalled()
  })
})
