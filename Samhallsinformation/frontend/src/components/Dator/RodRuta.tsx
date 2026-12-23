import type { ReactNode } from 'react'

interface Props {
  rad: string
  rubrik: string
  text?: string
  /** Lång text från flödet kortas till två rader. Ett meddelande visas alltid helt. */
  korta?: boolean
  åtgärd?: ReactNode
}

/** Ett kritiskt larm överst i mittkolumnen på dator. */
export default function RodRuta({ rad, rubrik, text, korta = false, åtgärd }: Props) {
  return (
    <div className="flex items-center gap-4 rounded-[14px] bg-[#dc2626] text-white px-[18px] py-3.5">
      <div className="flex-1 min-w-0">
        <p className="text-xs font-semibold">{rad}</p>
        <p className="mt-0.5 text-lg font-bold leading-snug break-words">{rubrik}</p>
        {text && (
          <p className={`mt-0.5 text-sm break-words ${korta ? 'line-clamp-2' : ''}`}>{text}</p>
        )}
      </div>
      {åtgärd}
    </div>
  )
}
