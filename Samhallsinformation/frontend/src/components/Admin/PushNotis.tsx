// Så här ser en "Ny version"-push ut på en telefon. Används i pushflödet och
// i formuläret för en schemalagd lansering.
export default function PushNotis({
  version,
  text,
  när = 'nu',
}: {
  version: string
  text: string
  när?: string
}) {
  return (
    <div className="flex gap-2.5 items-start rounded-xl bg-white border border-slate-200 shadow-sm px-3 py-2.5 text-slate-800">
      <span className="w-7 h-7 shrink-0 rounded-lg bg-violet-600 text-white text-[10px] font-bold flex items-center justify-center">
        SI
      </span>
      <div className="min-w-0">
        <p className="text-[11px] text-slate-400">Samhällsinformation · {när}</p>
        <p className="text-sm font-bold break-words">Ny version: {version || '…'}</p>
        <p className="text-sm break-words">{text || 'Texten du skriver visas här.'}</p>
      </div>
    </div>
  )
}
