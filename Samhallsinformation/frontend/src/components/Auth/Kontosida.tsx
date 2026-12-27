import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router'
import { useTheme } from '../../context/ThemeContext'
import { SMAL_FRAGA, useArMobil } from '../../hooks/useArMobil'
import { RAM, YTA } from '../Dator/stil'
import Undersida from '../NewsFeed/Undersida'

interface Props {
  titel: string
  /** Raden under namnet i den gamla designen. */
  gammalRad?: string
  /** Raden under rubriken på dator i den nya designen. */
  ingress?: string
  /** Visar en tillbakapil på mobil i den nya designen. */
  tillbakapil?: boolean
  /** Länkar under rutan. */
  under?: ReactNode
  children: ReactNode
}

/** Ramen runt Logga in och de andra sidorna som hör till ett konto men inte har någon meny. */
export default function Kontosida({
  titel,
  gammalRad,
  ingress,
  tillbakapil = false,
  under,
  children,
}: Props) {
  const { nyDesign } = useTheme()
  const ärSmal = useArMobil(SMAL_FRAGA)
  const navigate = useNavigate()

  // Från en delad länk eller ett nytt fönster finns ingen sida att backa till.
  function tillbaka() {
    const idx = (window.history.state as { idx?: number } | null)?.idx ?? 0
    if (idx > 0) navigate(-1)
    else navigate('/')
  }

  if (!nyDesign) {
    return (
      <div className="min-h-full bg-slate-50 dark:bg-slate-900 flex items-center justify-center px-4">
        <div className="w-full max-w-sm">
          <div className="text-center mb-8">
            <span className="text-2xl font-bold text-violet-600">Samhällsinfo</span>
            {gammalRad && (
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{gammalRad}</p>
            )}
          </div>
          <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 p-8">
            {children}
          </div>
          {under && (
            <div className="text-center text-sm text-slate-500 dark:text-slate-400 mt-5">
              {under}
            </div>
          )}
        </div>
      </div>
    )
  }

  if (ärSmal) {
    return (
      <div className="relative h-full">
        <Undersida
          titel={titel}
          undertitel="Samhällsinformation"
          egenSida
          onTillbaka={tillbakapil ? tillbaka : undefined}
        >
          <div className="max-w-md mx-auto px-5 pt-[18px] pb-8">
            {children}
            {under && (
              <div className="mt-[18px] text-center text-sm [&_a]:font-semibold [&_a]:underline">
                {under}
              </div>
            )}
          </div>
        </Undersida>
      </div>
    )
  }

  return (
    <div className="h-full overflow-y-auto bg-[#f8fafc] dark:bg-slate-950 text-slate-900">
      <header className={`h-16 flex items-center px-6 border-b ${YTA} ${RAM}`}>
        <Link to="/" className="text-lg font-bold">
          Samhällsinformation
        </Link>
      </header>
      <main className="w-[466px] mx-auto pt-14 pb-10">
        <div className={`px-8 py-7 rounded-2xl border ${YTA} ${RAM}`}>
          <h1 className="text-[22px] leading-tight font-bold">{titel}</h1>
          {ingress && <p className="mt-1 text-sm text-slate-500">{ingress}</p>}
          <div className="mt-3.5">{children}</div>
          {under && (
            <div className="mt-[18px] text-center text-sm [&_a]:font-semibold [&_a]:underline">
              {under}
            </div>
          )}
        </div>
        <p className="mt-4 text-center text-xs text-slate-500">
          Samhällsinformation är ingen myndighet. Vi länkar till källan.
        </p>
      </main>
    </div>
  )
}
