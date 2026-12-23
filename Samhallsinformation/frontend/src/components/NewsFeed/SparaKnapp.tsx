import { useState } from 'react'
import { Link } from 'react-router'

interface Props {
  klass: string
  inloggad: boolean
  sparad: boolean
  okänt: boolean
  onVäxla: () => void
}

/** Spara. En besökare får veta att det kräver ett konto när knappen trycks. */
export default function SparaKnapp({ klass, inloggad, sparad, okänt, onVäxla }: Props) {
  const [frågar, setFrågar] = useState(false)

  if (inloggad)
    return (
      <button
        type="button"
        onClick={onVäxla}
        disabled={okänt}
        aria-pressed={sparad}
        className={klass}
      >
        {sparad ? 'Sparad' : 'Spara'}
      </button>
    )

  return (
    <>
      <button
        type="button"
        onClick={() => setFrågar((v) => !v)}
        aria-expanded={frågar}
        className={klass}
      >
        Spara
      </button>
      {frågar && (
        <p role="status" className="order-last basis-full mt-1 text-sm text-slate-600">
          Du behöver ett konto för att spara händelser.{' '}
          <Link to="/login" className="font-semibold text-violet-600 hover:underline">
            Logga in
          </Link>
        </p>
      )}
    </>
  )
}
